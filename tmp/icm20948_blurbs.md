# ICM-20948 datasheet blurbs: driver setup sequence

Screenshots live in `tmp/` (relative to site root); move them to `images/` and update the paths below before publishing. Sequence follows `truckbot/src/icm20948_driver/src/rpi5ICM20948.cpp` setup order. Bus delays (`sleep_for` between every write) omitted from snippets for brevity.

---

## §8.1 WHO_AM_I: verify the chip

![WHO_AM_I register description](../tmp/icm_whoami.png)

The datasheet fixes WHO_AM_I (register 0x00) at 0xEA; anything else means the chip isn't at address 0x68 on bus 1, and the constructor fails fast instead of hanging later in a busy-wait.

The register map is banked. 0x00 is WHO_AM_I in bank 0 but GYRO_SMPLRT_DIV in bank 2. So the driver pins REG_BANK_SEL (0x7F) to bank 0 first; that register exists in every bank, so the write works from any state.

```cpp
lgI2cWriteByteData(handle, REG_BANK_SEL, 0x00);
int whoAmI = lgI2cReadByteData(handle, WHO_AM_I);
if (whoAmI != DEVICE_ID) {
    lgI2cClose(handle);
    throw std::runtime_error(fmt::format(
        "No ICM20948 at I2C address 0x{:02X} (WHO_AM_I returned {}, expected 0x{:02X})",
        device, whoAmI, DEVICE_ID));
}
```

---

## §8.4 PWR_MGMT_1: wake from sleep

![PWR_MGMT_1 register description](../tmp/icm_pwr_mgmt_1.png)

The device comes up out of reset with SLEEP set. The driver reads PWR_MGMT_1 and writes back `reg & 0b10111111`, clearing only bit 6 and leaving every other configuration bit untouched. This is the datasheet's read-modify-write pattern.

```cpp
reg = lgI2cReadByteData(handle, PWR_MGMT_1);
lgI2cWriteByteData(handle, PWR_MGMT_1, reg & 0b10111111);
```

The same register does the hard reset:

```cpp
lgI2cWriteByteData(handle, PWR_MGMT_1, 0x80);   // HRESET
waitForBitClear(PWR_MGMT_1, 0b10000000, 5);     // poll until self-clearing bit drops
```

---

## §10.15 ACCEL_CONFIG: set the accelerometer range

![ACCEL_CONFIG register description](../tmp/icm_accel_config.png)

Bank 2, register 0x1C. The driver writes 0x1B: ACCEL_FS_SEL = 011 → ±4 g full scale, and DLPF_CFG = 011 → 41 Hz bandwidth, low-pass filter on. The ±4 g range is chosen for a rover that can pitch over ramps; the filter keeps road vibration out of the integration.

```cpp
lgI2cWriteByteData(handle, REG_BANK_SEL, 0x20);   // bank 2
lgI2cWriteByteData(handle, ACCEL_CONFIG, 0x1B);   // ±4g, DLPF 41 Hz
accelScale = 4.0f;
```

---

## §10.2 GYRO_CONFIG_1: set the gyroscope range

![GYRO_CONFIG_1 register description](../tmp/icm_gyro_config_1.png)

Bank 2, register 0x1B. Also 0x1B: GYRO_FS_SEL = 011 → ±500 dps. This is the range the scale factor in the conversion code assumes. Change the register and you must change the divisor too.

```cpp
lgI2cWriteByteData(handle, GYRO_CONFIG_1, 0x1B);   // ±500 dps
gyroScale = 500.0f;
```

---

## §8.6 INT_PIN_CFG: enable I2C bypass

![INT_PIN_CFG register description](../tmp/icm_int_pin_cfg.png)

Bank 0, register 0x37. The driver writes 0x02, setting BYPASS_EN. This routes the host's I2C bus through the chip's internal I2C master, which is what makes it possible to talk to the AK09916 magnetometer at 0x0C without a second bus or a mux.

```cpp
lgI2cWriteByteData(handle, REG_BANK_SEL, 0x00);
lgI2cWriteByteData(handle, INT_PIN_CFG, 0x02);   // BYPASS_EN
```

---

## §11.2 I2C_MST_CTRL: configure the master clock

![I2C_MST_CTRL register description](../tmp/icm_i2c_mst_ctrl.png)

Bank 3, register 0x24. The driver writes 0x17: MULT_MSTCLK = 010 → 345.6 kHz master clock (per the clock table at the end of the register descriptions), I2C_MST_RST disabled, fast-master bit cleared. The mag's datasheet tops out well below this, but the chip needs the clock configured before any slave transaction.

```cpp
lgI2cWriteByteData(handle, REG_BANK_SEL, 0x30);   // bank 3
lgI2cWriteByteData(handle, I2C_MST_CTRL, 0x17);   // 345.6 kHz master clock
```

---

## §8.2 USER_CTRL: enable the I2C master

![USER_CTRL register description](../tmp/icm_user_ctrl.png)

Bank 0, register 0x03. The driver sets bit 5, I2C_MST_EN, on top of whatever was already there. Per §8.2 this enables the on-chip I2C master. Without it, none of the SLV0/SLV4 registers do anything.

```cpp
lgI2cWriteByteData(handle, REG_BANK_SEL, 0x00);
reg = lgI2cReadByteData(handle, USER_CTRL);
lgI2cWriteByteData(handle, USER_CTRL, reg | 0b00100000);   // I2C_MST_EN
```

---

## §11.4–11.6 I2C_SLV0_ADDR / REG / CTRL: auto-read the magnetometer

![I2C_SLV0 register descriptions](../tmp/icm_i2c_slv0.png)

The auto-read path. The driver programs slave 0 to read 8 bytes starting at register 0x11 (the AK09916's XOUT block) from address 0x8C (0x0C with the R/W bit set) and sets I2C_SLV0_CTRL = 0x89 to enable the slave with a group read. From this point the magnetometer data lands in the sensor block on every sample without host intervention.

```cpp
lgI2cWriteByteData(handle, REG_BANK_SEL, 0x30);
lgI2cWriteByteData(handle, I2C_SLV0_ADDR, 0x8C);   // mag @ 0x0C, read
lgI2cWriteByteData(handle, I2C_SLV0_REG, 0x11);    // XOUT block
lgI2cWriteByteData(handle, I2C_SLV0_CTRL, 0x89);   // enable, 8-byte group read
```

Before this, `writeMagReg(MAG_CONTROL_2, 0x00)` → `0x02` puts the AK09916 into continuous mode 1, and `readMagReg(MAG_WHO_AM_I)` verifies the mag is actually there.

---

## §11.20–11.22 I2C_SLV4_ADDR / REG / CTRL: on-demand magnetometer access

![I2C_SLV4 register descriptions](../tmp/icm_i2c_slv4.png)

The on-demand path, used by `readMagReg`/`writeMagReg`. Slave 4 is programmed with the target register, then I2C_SLV4_CTRL = 0x80 fires a single transaction; the driver polls I2C_MST_STATUS until the done bit clears and reads the result from I2C_SLV4_DI. This is how the mag's own registers get configured and verified at startup.

```cpp
void rpi5ICM20948::writeMagReg(uint8_t reg, uint8_t data) {
    lgI2cWriteByteData(handle, REG_BANK_SEL, 0x30);
    lgI2cWriteByteData(handle, I2C_SLV4_ADDR, 0x0C);
    lgI2cWriteByteData(handle, I2C_SLV4_REG, reg);
    lgI2cWriteByteData(handle, I2C_SLV4_DO, data);
    lgI2cWriteByteData(handle, I2C_SLV4_CTRL, 0x80);          // execute
    lgI2cWriteByteData(handle, REG_BANK_SEL, 0x00);
    waitForBitClear(I2C_MST_STATUS, 0b00100000, duration);    // poll done bit
}
```

`readMagReg` is the same with `I2C_SLV4_ADDR = 0x8C` and the result read from `I2C_SLV4_DI`.

---

## §8.65 REG_BANK_SEL: switch register banks

![REG_BANK_SEL register description](../tmp/icm_reg_bank_sel.png)

The register that governs every other register. Bits 7:4 select which bank the next access lands in, 0x00 for bank 0, 0x20 for bank 2, 0x30 for bank 3. The driver switches banks explicitly around each group of writes, because ACCEL_CONFIG/GYRO_CONFIG_1 live in bank 2 and the I2C master registers live in bank 3.

```cpp
lgI2cWriteByteData(handle, REG_BANK_SEL, 0x00);   // bank 0
lgI2cWriteByteData(handle, REG_BANK_SEL, 0x20);   // bank 2: sensor config
lgI2cWriteByteData(handle, REG_BANK_SEL, 0x30);   // bank 3: I2C master
```

---

## §8.18 ACCEL_XOUT_H: read the sensor data

![ACCEL_XOUT_H register description](../tmp/icm_accel_xout_h.png)

The payoff. The driver does one 12-byte block read starting at 0x2D: accel X/Y/Z, then gyro X/Y/Z, each as a big-endian 16-bit two's-complement pair. One transaction, consistent sample timestamps across all six axes. That is why the block read exists at all.

```cpp
int success = lgI2cReadI2CBlockData(handle, ACCEL_XOUT_H, data, 12);
uiAx = (int16_t)(data[0] << 8) | data[1];
// ... data[2..11] for Ay, Az, Gx, Gy, Gz
ax = (uiAx / (32768.0f / accelScale) * G2MPSS) - accelOffset.x();
```

---

## Note to self

Code comment in `rpi5ICM20948.cpp:79` says "set mag to poweroff, sleep, then set to continuous mode 1", but the second write is `MAG_CONTROL_2 = 0x02`, double-check against the AK09916 datasheet before describing it as continuous mode 1 in the article.