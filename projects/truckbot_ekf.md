## Truckbot Dead Reckoning

Now that we have some sensor measurements coming in, we can put together a decent estimate of where we are in the world relative to where we started. A common filter used in state estimation is the Extended Kalman Filter, a version of the base Kalman Filter that handles non-linearity through the first-order Taylor Series expansion. 

Typically, this would be done via a predict and update step that propagates the dynamics forward and corrects with a measurement. In a non-GPS denied environment, a robot would be able to directly propagate its dynamics forward, then perform an update step on its location via a GPS fix to get a continuous estimate. However, the truckbot operates indoors, and with its sensor payload there is no direct observable measurement on vehicle pose.

So, we can still propagate state forward using the encorder and imu data, but we have no real way of correcting. Thus, the EKF we run is purely prediction, simply pushing the robot forward with dead reckoning. We will have to build in a different module for correcting its position. 

For reference, a standard EKF runs a two-step cycle at every time step $k$. First it predicts the state and covariance forward through the motion model $f$,

$$
\hat{\mathbf{x}}\_k^{-} = f(\hat{\mathbf{x}}\_{k-1}, u_k, 0)
$$

$$
\mathbf{P}\_k^{-} = \mathbf{G}\_k \mathbf{P}\_{k-1} \mathbf{G}\_k^{T} + \mathbf{Q}\_k
$$

where $\mathbf{G}\_k$ is the Jacobian of $f$ with respect to the state, evaluated at the previous estimate, and $\mathbf{Q}\_k$ is the process noise covariance, which we build from the input Jacobian $\mathbf{V}\_k$ and input noise covariance $\mathbf{M}\_k$ as $\mathbf{Q}\_k = \mathbf{V}\_k \mathbf{M}\_k \mathbf{V}\_k^{T}$. Then, when a measurement $z_k$ arrives from the observation model $h$, the filter corrects the prediction with the Kalman gain $\mathbf{K}\_k$,

$$
\mathbf{y}\_k = z_k - h(\hat{\mathbf{x}}\_k^{-})
$$

$$
\mathbf{S}\_k = \mathbf{H}\_k \mathbf{P}\_k^{-} \mathbf{H}\_k^{T} + \mathbf{R}\_k, \qquad \mathbf{K}\_k = \mathbf{P}\_k^{-} \mathbf{H}\_k^{T} \mathbf{S}\_k^{-1}
$$

$$
\hat{\mathbf{x}}\_k = \hat{\mathbf{x}}\_k^{-} + \mathbf{K}\_k \mathbf{y}\_k, \qquad \mathbf{P}\_k = (\mathbf{I} - \mathbf{K}\_k \mathbf{H}\_k) \mathbf{P}\_k^{-}
$$

with the measurement Jacobian $\mathbf{H}\_k$ and measurement noise covariance $\mathbf{R}\_k$. Because the truckbot has no absolute measurement of its pose to feed this update step, only the prediction half of these equations runs here.

## State and Measurements

We will be tracking a simple state vector with this EKF:

$$
\mathbf{x} = \begin{bmatrix} x \\\\ y \\\\ \theta \end{bmatrix}
$$

We will be using two measurements to push the state forward: encoder ticks and imu data. From the [encoder page](#truckbot_encoders), we know that we get the estimated linear and angular velocities from that node. Additionally, we know from our [imu page](#truckbot_imu), that we get raw linear acceleration, angular velocity, and magnetometer data on the wire.

These two signals are collected into the control input $u_k$ that drives the prediction: linear velocity $v_k$ from the encoders and yaw rate $\omega_k$ from the IMU,

$$
u_k = \begin{bmatrix} v_k \\\\ \omega_k \end{bmatrix}
$$

propagated forward over the time step $dt$.

Going forward we will integrate the wheel speeds directly, but we will only be using angular velocity data from the IMU since it is the most reliable I have seen from the sensor. 

## The Motion Model

We propagate the state forward by assuming the truckbot holds its linear and angular velocity constant over each time step $dt$. Under that assumption the robot traces a circular arc, and integrating the arc in closed form gives the exact next state. Writing $\theta_{k-1}$ for the previous heading,

$$
x_k = x_{k-1} + \frac{v_k}{\omega_k}\left[\sin(\theta_{k-1} + \omega_k dt) - \sin(\theta_{k-1})\right]
$$

$$
y_k = y_{k-1} + \frac{v_k}{\omega_k}\left[\cos(\theta_{k-1}) - \cos(\theta_{k-1} + \omega_k dt)\right]
$$

$$
\theta_k = \theta_{k-1} + \omega_k dt
$$

These equations are implemented below, returning a vector of displacement that we add to the previous state. 

```cpp
Vector3d EKF::position_prediction(const Vector3d& u_t_1, const float& v_t, const float& w_t, const double& dt) {
    double prev_theta = u_t_1[2];
    return Vector3d(((-v_t / w_t) * sin(prev_theta)) + ((v_t / w_t) * sin(prev_theta + w_t * dt)),
                    ((v_t / w_t) * cos(prev_theta)) - ((v_t / w_t) * cos(prev_theta + w_t * dt)),
                    w_t * dt);
}
```

The current implementation substitutes a small constant offset ($\omega_k = 10^{-6}$) whenever $|\omega_k| < 10^{-6}$, which is accurate for the position update since the arc formulas are continuous at $\omega_k = 0$.

## Jacobians G and V

Next we need our two Jacobian that are part of the prediction stage: $\mathbf{G}$, the motion model differentiated with respect to the state, and $\mathbf{V}$, the same thing differentiated with respect to the control input. 

First, we set up $\mathbf{G}$: 

$$
\mathbf{G} = \begin{bmatrix} \frac{\partial x_k}{\partial x_{k-1}} & \frac{\partial x_k}{\partial y_{k-1}} & \frac{\partial x_k}{\partial \theta_{k-1}} \\\\ \frac{\partial y_k}{\partial x_{k-1}} & \frac{\partial y_k}{\partial y_{k-1}} & \frac{\partial y_k}{\partial \theta_{k-1}} \\\\ \frac{\partial \theta_k}{\partial x_{k-1}} & \frac{\partial \theta_k}{\partial y_{k-1}} & \frac{\partial \theta_k}{\partial \theta_{k-1}} \end{bmatrix}
$$

Most of these collapse: $x_k$ doesn't depend on $y_{k-1}$ and vice versa, the heading update ignores position entirely, and $\partial x_k / \partial x_{k-1} = \partial y_k / \partial y_{k-1} = \partial \theta_k / \partial \theta_{k-1} = 1$. That leaves the two displacement derivatives with respect to $\theta_{k-1}$:

$$
\frac{\partial x_k}{\partial \theta_{k-1}} = \frac{v_k}{\omega_k}\left[\cos(\theta_{k-1} + \omega_k dt) - \cos(\theta_{k-1})\right]
$$

$$
\frac{\partial y_k}{\partial \theta_{k-1}} = \frac{v_k}{\omega_k}\left[\sin(\theta_{k-1} + \omega_k dt) - \sin(\theta_{k-1})\right]
$$

So the full $3\times3$ motion Jacobian is:

$$
\mathbf{G}\_k = \begin{bmatrix} 1 & 0 & \frac{\partial x_k}{\partial \theta_{k-1}} \\\\ 0 & 1 & \frac{\partial y_k}{\partial \theta_{k-1}} \\\\ 0 & 0 & 1 \end{bmatrix}
$$

```cpp
MatrixXd EKF::generate_Gt(const Vector3d& u_t_1, const float& v_t, const float& w_t, const double& dt) {
    Matrix3d Gt = Matrix3d::Identity();
    double prev_theta = u_t_1[2];

    Gt(0, 2) = ((-v_t / w_t) * cos(prev_theta)) + ((v_t / w_t) * cos(prev_theta + w_t * dt));
    Gt(1, 2) = ((-v_t / w_t) * sin(prev_theta)) + ((v_t / w_t) * sin(prev_theta + w_t * dt));

    spdlog::debug("Gt matrix:\n {}\n", Gt);
    return Gt;
}
```

$\mathbf{V}$ is 3×2 because there are three state variables and two inputs, and every cell is a partial derivative of a state with respect to an input:

$$
\mathbf{V} = \begin{bmatrix} \frac{\partial x_k}{\partial v_k} & \frac{\partial x_k}{\partial \omega_k} \\\\ \frac{\partial y_k}{\partial v_k} & \frac{\partial y_k}{\partial \omega_k} \\\\ \frac{\partial \theta_k}{\partial v_k} & \frac{\partial \theta_k}{\partial \omega_k} \end{bmatrix}
$$

The first column is the derivative with respect to $v$, which is pretty simple since $v$ just scales the arc:

$$
\frac{\partial x_k}{\partial v_k} = \frac{1}{\omega_k}\left[\sin(\theta_{k-1} + \omega_k dt) - \sin(\theta_{k-1})\right]
$$

$$
\frac{\partial y_k}{\partial v_k} = \frac{1}{\omega_k}\left[\cos(\theta_{k-1}) - \cos(\theta_{k-1} + \omega_k dt)\right]
$$

The second column is with respect to $\omega$, which is where it gets messier:

$$
\frac{\partial x_k}{\partial \omega_k} = \frac{v_k\left[\sin(\theta_{k-1}) - \sin(\theta_{k-1} + \omega_k dt)\right]}{\omega_k^2} + \frac{v_k \cos(\theta_{k-1} + \omega_k dt) dt}{\omega_k}
$$

$$
\frac{\partial y_k}{\partial \omega_k} = \frac{-v_k\left[\cos(\theta_{k-1}) - \cos(\theta_{k-1} + \omega_k dt)\right]}{\omega_k^2} + \frac{v_k \sin(\theta_{k-1} + \omega_k dt) dt}{\omega_k}
$$

The bottom row is easier, heading advances by $\omega dt$, so $\partial \theta_k / \partial v_k = 0$ so we have $\partial \theta_k / \partial \omega_k = dt$. Simplified:

$$
\mathbf{V}\_k = \begin{bmatrix} \frac{\partial x_k}{\partial v_k} & \frac{\partial x_k}{\partial \omega_k} \\\\ \frac{\partial y_k}{\partial v_k} & \frac{\partial y_k}{\partial \omega_k} \\\\ 0 & dt \end{bmatrix}
$$

```cpp
MatrixXd EKF::generate_Vt(const Vector3d& u_t_1, const float& v_t, const float& w_t, const double& dt) {
    MatrixXd Vt = MatrixXd::Zero(3, 2);
    double prev_theta = u_t_1[2];

    Vt(0, 0) = (-sin(prev_theta) + sin(prev_theta + w_t * dt)) / w_t;
    Vt(0, 1) = (( v_t * (sin(prev_theta) - sin(prev_theta + w_t * dt))) / pow(w_t,2)) + 
               (( v_t * cos(prev_theta + w_t * dt) * dt) / w_t);
    Vt(1, 0) = (cos(prev_theta) - cos(prev_theta + w_t * dt)) / w_t;
    Vt(1, 1) = (( - v_t * (cos(prev_theta) - cos(prev_theta + w_t * dt))) / pow(w_t,2)) + 
               (( v_t * sin(prev_theta + w_t * dt) * dt) / w_t);
    Vt(2, 0) = 0;
    Vt(2, 1) = dt;

    spdlog::debug("Vt matrix:\n {}\n", Vt);
    return Vt;
}
```

## Noise Model Mt and Covariance Propagation

$\mathbf{M}$ is the covariance of the control input noise, which is how much we trust the encoder velocity and IMU yaw rate. It is diagonal since we treat the two as uncorrelated, and each variance grows with the square of both the velocity and the yaw rate, scaled by the $\alpha$ parameters:

$$
\mathbf{M}\_k = \begin{bmatrix} \alpha_1 v_k^2 + \alpha_2 \omega_k^2 & 0 \\\\ 0 & \alpha_3 v_k^2 + \alpha_4 \omega_k^2 \end{bmatrix}
$$

The $\alpha$ values come from config and are pure tuning knobs. The right numbers depend on the actual sensor noise, which we have not measured yet.

```cpp
MatrixXd EKF::generate_Mt(const float& v_t, const float& w_t) {
    MatrixXd Mt = MatrixXd::Zero(2, 2);
    Mt(0, 0) = (alpha_1 * (pow(v_t, 2))) + (alpha_2 * (pow(w_t, 2)));
    Mt(1, 1) = (alpha_3 * (pow(v_t, 2))) + (alpha_4 * (pow(w_t, 2)));

    spdlog::debug("Mt matrix:\n {}\n", Mt);
    return Mt;
}
```

Finally, we can get the updated covariance for the current prediction: 

$$
\mathbf{P}\_k^{-} = \mathbf{G}\_k \mathbf{P}\_{k-1} \mathbf{G}\_k^{T} + \mathbf{Q}\_k
$$

```cpp
this->P = Gt * this->P * Gt.transpose() + Vt * Mt * Vt.transpose(); 
```

## Prediction Step

Whenever the ekf loop is run, these three lines update the state and the covariance estimate in the `predict` call. 

```cpp
this->x = this->x + position_prediction(u_t_1, v_t, w_t, dt);
this->x[2] = wrapAngle(this->x[2]);
this->P = Gt * this->P * Gt.transpose() + Vt * Mt * Vt.transpose(); 
```

Surrounding the predict call are some basic error handling, and the small anglular vel error we mentioned earlier. 

```cpp
void EKF::ekf_loop(Vector3d& u_t_1, const float& v_t, const float& w_t, const double& dt) {
    if (!(dt > 0.0)) {
        spdlog::warn("ekf_loop: non-positive dt {}, skipping predict", dt);
        return;
    }
    if (dt > kMaxDt) {
        spdlog::warn("ekf_loop: dt {} exceeds {}, skipping predict", dt, kMaxDt);
        return;
    }
    if (fabs(w_t) < 1e-6) {
        // small constant offset so the arc expressions don't divide by ~0
        predict(u_t_1, v_t, 0.000001, dt);
    } else {
        predict(u_t_1, v_t, w_t, dt);
    }
}
```

## Running and Publishing Data from the EKF

In our ros2 node, we maintain subscribers to the imu and encoders that mantain the most recent estimates of $\mathbf{\omega_k}$ and $\mathbf{v_k}$. The subscriber callback for $\mathbf{v_k}$ is what triggers and ekf prediction step. 

```cpp
void odomCallback(const nav_msgs::msg::Odometry::SharedPtr msg)
        {
          double v_t = msg->twist.twist.linear.x;
          double w_t = latest_w_imu_;
          double curTime = std::chrono::duration<double>(
                std::chrono::system_clock::now().time_since_epoch()
            ).count();
          double dt = curTime - prevTime;
          prevTime = curTime;
          state->ekf_loop(state->x, v_t, w_t, dt);
```

Following the loop, we extract that state information and publish it over the wire.

Importantly, what we are publishing here is the `odom -> base_link` transformation. This makes the distance / rotation that the vehicle has moved purely measured with encoders / imu available over the wire for our downstream nodes to use. 

```cpp
// Broadcast odom -> base_link transform
          geometry_msgs::msg::TransformStamped tf_msg;
          tf_msg.header.stamp = this->now();
          tf_msg.header.frame_id = "odom";
          tf_msg.child_frame_id = "base_link";
```

Critically, the `particle_filter` node will need this information. 