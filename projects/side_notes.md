<div style="text-align:center; margin: 1.5rem 0;">
	<img src="../images/side_notes.png" alt="Side Notes" style="width: 30%;" />
</div>

A running collection of small things worth writing down that don't belong in an article on their own.

## lgpio

The truckbot's drivers talk to hardware through [lgpio](https://github.com/joan2937/lg), a small C library for the Pi's GPIO and I2C peripherals. It keeps the drivers dependency-free: no ROS, no Python, just a handful of calls.

Every use starts with a handle. For I2C, `lgI2cOpen(bus, address, flags)` opens the bus at the device's address (the IMU driver uses bus 1, address 0x68). For GPIO, `lgGpiochipOpen(chip)` opens the GPIO chip (the motor and encoder drivers use it for the pins). Both return a negative errno on failure, so check before use.

The IMU driver then uses three calls:

```cpp
lgI2cWriteByteData(handle, REG_BANK_SEL, 0x00); // write one register
reg = lgI2cReadByteData(handle, PWR_MGMT_1);    // read one register
lgI2cReadI2CBlockData(handle, ACCEL_XOUT_H, data, 12); // burst read
```

The block read is a single I2C transaction, which is why the accel and gyro samples all come from one burst and share a sample timestamp. The encoder page uses the GPIO side of the library for reading quadrature pins.

Install from source: `git clone https://github.com/joan2937/lg && make && sudo make install`.