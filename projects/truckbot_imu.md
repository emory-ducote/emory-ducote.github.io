<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/icm20948/board.jpg" alt="ICM20948 IMU" style="width: 20%;" />
</div>

## The ICM20948

For intertial measurement, the truckbot uses a cheap, 9 degree-of-freedom sensor: the [ICM 20948](https://www.aliexpress.us/item/3256808441716384.html?src=google&src=google&albch=shopping&acnt=708-803-3821&isdl=y&slnk=&plac=&mtctp=&albbt=Google_7_shopping&aff_platform=google&aff_short_key=UneMJZVf&gclsrc=aw.ds&albagn=888888&ds_e_adid=&ds_e_matchtype=&ds_e_device=c&ds_e_network=x&ds_e_product_group_id=&ds_e_product_id=en3256808441716384&ds_e_product_merchant_id=5851713403&ds_e_product_country=US&ds_e_product_language=en&ds_e_product_channel=online&ds_e_product_store_id=&ds_url_v=2&albcp=20417933951&albag=&isSmbAutoCall=false&needSmbHouyi=false&gad_source=1&gad_campaignid=20422531327&gclid=CjwKCAiAuaPZBhBXEiwAYNuvuuZ6WBnMjkTtSVAKLnv704np4suhgvVJ4phPHYeCIKOAvZoIrTc3PBoCKJ8QAvD_BwE&gatewayAdapt=glo2usa) ([datasheet](../images/icm20948/icm20948_datasheet.pdf). It contains a gyroscope, accelerometer, and a magentometer. They are rated with several modes as follows:

- Gyroscope: ±250, ±500, ±1000, or ±2000 dps
- Accelerometer: ±2g, ±4g, ±8g, or ±16g 
- Magnetometer: Up to ±4900 µT

## Our Setup

For the truckbot, I chose ±500 dps and ±4g for the gyroscope and the accelerometer respectively. We will primarily be using the gyroscope to integrate angular velocity here. It is nice to have the data from the accelerometer and magnetometer for reference, but I plan on leaning on the encoders for positional information and magnetometers aren't known for being the best indoors given the interference insdie a house. 

We will be using the i2c interface to talk to the chip, the pi hat on top of our rpi5 has the SDA and SCL pins for i2c bus 1 (GPIO 2 and GPIO 3, physical header pins 3 and 5) broken out for easy connection. It is visible on the bottom of the pi hat below: 

<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/pcb_image.png" alt="PI HAT" style="width: 20%;" />
</div>

## Reading the IMU

For interfacing with the chip, we use the [lgpio](#side_notes) library's built in i2c control. There is a particular sequence to start things up. Below we'll walk through the datasheet and corresponding snippets. All the code referenced below comes from the [icm 20948 package](https://github.com/emory-ducote/truckbot/tree/main/src/icm20948_driver) in the [truckbot code repository](https://github.com/emory-ducote/truckbot/tree/main).

Every register access goes through two small helpers for error handling:

```cpp
void ICM20948::writeReg(uint8_t reg, uint8_t value) {
    int rc = lgI2cWriteByteData(handle, reg, value);
    if (rc < 0) {
        throw std::runtime_error(fmt::format("I2C write to reg 0x{:02X} failed (lgpio error {})", reg, rc));
    }
}

int ICM20948::readReg(uint8_t reg) {
    int rc = lgI2cReadByteData(handle, reg);
    if (rc < 0) {
        throw std::runtime_error(fmt::format("I2C read of reg 0x{:02X} failed (lgpio error {})", reg, rc));
    }
    return rc;
}
```

The datasheet fixes WHO_AM_I (register 0x00) at 0xEA, so we select the 0 register bank first then do the read. 

<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/icm20948/icm_whoami.png" alt="WHO_AM_I register description" style="width: 60%;" />
</div>

We check that the chip responds with the expected device ID.

```cpp
writeReg(REG_BANK_SEL, 0x00);
int whoAmI = readReg(WHO_AM_I);
if (whoAmI != DEVICE_ID) {
    throw std::runtime_error(fmt::format(
        "No ICM20948 at I2C address 0x{:02X} (WHO_AM_I returned {}, expected 0x{:02X}); check wiring with `i2cdetect -y 1`",
        device, whoAmI, DEVICE_ID));
}
```

PWR_MGMT_1 bit 6 (DEVICE_RESET) wakes the chip from sleep.

<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/icm20948/icm_pwr_mgmt_1.png" alt="PWR_MGMT_1 register description" style="width: 60%;" />
</div>

We read the register and write back with that bit cleared.

```cpp
reg = readReg(PWR_MGMT_1);
writeReg(PWR_MGMT_1, reg & 0b10111111);
```

ACCEL_CONFIG and GYRO_CONFIG_1 are defined in bank 2. The datasheet specifies the bit fields for range selection and configuration.

<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/icm20948/icm_accel_config.png" alt="ACCEL_CONFIG register description" style="width: 60%;" />
</div>

<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/icm20948/icm_gyro_config_1.png" alt="GYRO_CONFIG_1 register description" style="width: 60%;" />
</div>

We write 0x1B to both: ±4g range with DLPF enabled for the accelerometer, ±500 dps for the gyroscope.

```cpp
writeReg(REG_BANK_SEL, 0x20);   // bank 2
writeReg(ACCEL_CONFIG, 0x1B);   // ±4g, DLPF on
writeReg(GYRO_CONFIG_1, 0x1B);  // ±500 dps
```

INT_PIN_CFG bit 1 (BYPASS_EN) routes the host I2C bus through the chip's internal master, letting us reach the magnetometer at 0x0C.

<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/icm20948/icm_int_pin_cfg.png" alt="INT_PIN_CFG register description" style="width: 60%;" />
</div>

We set this bit to enable the bypass mode.

```cpp
writeReg(REG_BANK_SEL, 0x00);
writeReg(INT_PIN_CFG, 0x02);   // BYPASS_EN
```

I2C_MST_CTRL sets the master clock (345.6 kHz). USER_CTRL bit 5 (I2C_MST_EN) must be set before any SLV register takes effect.

<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/icm20948/icm_i2c_mst_ctrl.png" alt="I2C_MST_CTRL register description" style="width: 60%;" />
</div>

We configure the master clock and enable the internal I2C master.

```cpp
writeReg(REG_BANK_SEL, 0x30);   // bank 3
writeReg(I2C_MST_CTRL, 0x17);   // 345.6 kHz master clock
writeReg(REG_BANK_SEL, 0x00);
reg = readReg(USER_CTRL);
writeReg(USER_CTRL, reg | 0b00100000);   // I2C_MST_EN
```

The I2C_SLV0 registers control slave 0. We program it to auto-read 8 bytes from the magnetometer's XOUT block (register 0x11) at address 0x0C, so mag data arrives with every sensor sample.

<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/icm20948/icm_i2c_slv0.png" alt="I2C_SLV0 register descriptions" style="width: 60%;" />
</div>

We set up slave 0 to read the magnetometer automatically.

```cpp
writeReg(REG_BANK_SEL, 0x30);
writeReg(I2C_SLV0_ADDR, MAG_I2C_ADDR_READ);   // mag @ 0x0C, read
writeReg(I2C_SLV0_REG, 0x11);    // XOUT block
writeReg(I2C_SLV0_CTRL, 0x89);   // enable, 8-byte group read
```

The ACCEL_XOUT_H block starts the sensor data registers. A single 12-byte read from this address returns accel X/Y/Z then gyro X/Y/Z.

<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/icm20948/icm_accel_xout_h.png" alt="ACCEL_XOUT_H register description" style="width: 60%;" />
</div>

Before the burst read we switch back to bank 0, where the data registers live. The raw counts are signed 16-bit values whose full-scale span is 2^15; dividing by the configured range converts them to physical units (m/s² for the accelerometer, degrees for the gyroscope), and the bias offsets from calibration get subtracted here too.

```cpp
writeReg(REG_BANK_SEL, 0x00);
int success = lgI2cReadI2CBlockData(handle, ACCEL_XOUT_H, data, 12);
if (success < 0) {
    return success;
}

uiAx = (int16_t) (((uint16_t) (uint8_t) data[0] << 8) | (uint8_t) data[1]);
uiAy = (int16_t) (((uint16_t) (uint8_t) data[2] << 8) | (uint8_t) data[3]);
uiAz = (int16_t) (((uint16_t) (uint8_t) data[4] << 8) | (uint8_t) data[5]);
uiGx = (int16_t) (((uint16_t) (uint8_t) data[6] << 8) | (uint8_t) data[7]);
uiGy = (int16_t) (((uint16_t) (uint8_t) data[8] << 8) | (uint8_t) data[9]);
uiGz = (int16_t) (((uint16_t) (uint8_t) data[10] << 8) | (uint8_t) data[11]);

ax = (uiAx / (32768.0f / accelScale) * G2MPSS) - accelOffset.x();
ay = (uiAy / (32768.0f / accelScale) * G2MPSS) - accelOffset.y();
az = (uiAz / (32768.0f / accelScale) * G2MPSS) - accelOffset.z();

gx = (uiGx / (32768.0f / gyroScale) * DEG2RAD) - gyroOffset.x();
gy = (uiGy / (32768.0f / gyroScale) * DEG2RAD) - gyroOffset.y();
gz = (uiGz / (32768.0f / gyroScale) * DEG2RAD) - gyroOffset.z();
```

More on that bias I mentioned below.

## Bias Calibration

Every MEMS sensor has a bias that can corrupt our measurements. For each of our sensors, we can calculate their base offsets while the sensor is at rest, and use those offsets in our subsequent calculations. This adds some "start up time" for this node.

In `calibrateSensor()` we collect 40 samples spaced 125 ms apart, so we need to be static for ~5 seconds on startup. The accelerometer and gyroscope biases are just the mean of each axis. The magnetometer uses the midpoint of the observed min/max.

```cpp
for (int i = 0; i < calibrateSamples; ++i) {
    getAccelerometerAndGyroscopeData(ax, ay, az, gx, gy, gz);
    getMagnetometerData(ux, uy, uz);
    // ... accumulate sums and min/max
    usleep(125000);
}

accelOffset = accelSum / calibrateSamples;
gyroOffset = gyroSum / calibrateSamples;
magOffset = (magMax + magMin) * 0.5f;
```

## Publishing IMU Data

Finally, we need to control and consume these measurements with a ros2 node, so that the data is available on the wire. We make use of the built-in msg `sensor_msgs::msg::Imu` and a 10 ms timer for this.

```cpp
IMUPublisher() : Node("imu") {
    int deviceId = this->declare_parameter<int>("i2c_device", 0x68);

    publisher_ = this->create_publisher<sensor_msgs::msg::Imu>("imu", 10);
    timer_ = this->create_wall_timer(10ms, std::bind(&IMUPublisher::timer_callback, this));
    heartbeat_pub_ = this->create_publisher<truckbot_msgs::msg::Heartbeat>("/health/heartbeat", 10);
    heartbeat_timer_ = this->create_wall_timer(
        1s, std::bind(&IMUPublisher::heartbeat_callback, this));
    imu = std::make_shared<ICM20948>(deviceId);
}
```

The timer callback pulls all nine axes from the driver and packs them into the standard Imu message. Notably, there is no magnetometer raw field, so we just stick it in the orientation field. 

```cpp
void timer_callback() {
    auto message = sensor_msgs::msg::Imu();
    float ax, ay, az, gx, gy, gz, ux, uy, uz;
    int accelGyroRead = imu->getAccelerometerAndGyroscopeData(ax, ay, az, gx, gy, gz);
    int magRead = imu->getMagnetometerData(ux, uy, uz);
    // ... set health state from the two read results

    message.angular_velocity.x = gx;
    message.angular_velocity.y = gy;
    message.angular_velocity.z = gz;
    message.linear_acceleration.x = ax;
    message.linear_acceleration.y = ay;
    message.linear_acceleration.z = az;
    message.orientation.x = ux;   // magnetometer, see note above
    message.orientation.y = uy;
    message.orientation.z = uz;
    publisher_->publish(message);
}
```

This data then becomes available on the `/imu` topic. 