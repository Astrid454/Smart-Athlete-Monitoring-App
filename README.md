# Smart Athlete Monitoring

A web-based IoT athlete monitoring system using simulated wearable sensors, developed as a university project at the Technical University of Cluj-Napoca.

## Project Overview

Smart Athlete Monitoring enables Coaches and Athletes to monitor training sessions in real time. Instead of physical wearable devices, a standalone Java simulator generates heart rate, speed, and distance measurements.

The application supports live monitoring, training session management, heart-rate alerts, and historical performance analysis.

## Technologies Used

- **Backend:** Java 21, Spring Boot, Spring Security
- **Frontend:** Angular, TypeScript
- **Database:** PostgreSQL, Spring Data JPA, Flyway
- **Sensor Simulator:** Java
- **Communication:** REST API, STOMP over WebSocket
- **Testing:** JUnit, Testcontainers, Vitest, Playwright
- **Infrastructure:** Docker

## Main Features

- **Coach and Athlete roles** with JWT authentication and role-based access control.
- **Athlete management:** Coaches can create, edit, and deactivate athlete accounts.
- **Training sessions:** Start, pause, resume, stop, and adjust training intensity.
- **Live monitoring:** Heart rate, speed, distance, duration, and real-time charts.
- **Heart-rate alerts:** Automatic notifications when a configured threshold is exceeded.
- **Training history:** Completed sessions, statistics, charts, and recorded alerts.

## System Architecture

The system consists of four main components:

1. **Java Simulator** – Generates measurements for simulated wearable sensors.
2. **Spring Boot Backend** – Handles authentication, training sessions, measurements, and alerts.
3. **PostgreSQL Database** – Stores users, training sessions, measurements, and alerts.
4. **Angular Frontend** – Provides Coach and Athlete interfaces.

The simulator sends measurements to the backend using HTTP, while the backend delivers real-time updates to the frontend using WebSocket.

## Simulation Scenarios

The simulator supports two scenarios:

- **NORMAL:** Simulates regular heart-rate behavior during training.
- **HIGH_HEART_RATE:** Simulates elevated heart-rate values to demonstrate automatic alert generation.

Training intensity can be adjusted between RESTING, WALKING, JOGGING, and RUNNING.

## Testing

The system was validated through **208 automated tests**, covering backend functionality, sensor simulation, frontend components, and end-to-end workflows.

## Project Structure

```text
Smart-Athlete-Monitoring-App/
├── backend/
├── frontend/
├── simulator/
├── docs/
├── scripts/
├── compose.yaml
└── README.md
```

## Technical Documentation

- [Database Setup](docs/database-setup.md)
- [Authentication](docs/authentication.md)
- [Athlete Management](docs/athlete-management.md)
- [Training Session Core](docs/training-session-core.md)
- [Sensor Ingestion](docs/sensor-ingestion.md)
- [Live Training Events](docs/websocket.md)

## Authors

- Damian Sonia
- Ruba Astrid Teodora

Technical University of Cluj-Napoca (TUCN)
