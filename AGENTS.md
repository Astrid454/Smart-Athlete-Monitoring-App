# Smart Athlete Monitoring – AI Development Guidelines

## Project Overview

Smart Athlete Monitoring is a university IoT application for monitoring simulated athlete training sessions.

The system contains:
- **Frontend:** Angular 21, TypeScript, SCSS.
- **Backend:** Java 21, Spring Boot, Spring Security, Spring Data JPA.
- **Database:** PostgreSQL with Flyway migrations.
- **IoT Simulator:** Standalone Java application.
- **Communication:** REST APIs and WebSockets.

## Repository Structure

- `frontend/` – Angular application.
- `backend/` – Spring Boot application.
- `simulator/` – Standalone Java IoT simulator (planned).
- `docs/` – Architecture and technical documentation (planned).

## Development Workflow

1. Inspect the existing repository before proposing changes.
2. Identify the relevant GitHub issue and its scope.
3. Explain the intended implementation approach before modifying files.
4. Wait for developer approval before implementing substantial changes.
5. Implement only the functionality required by the current issue.
6. Follow existing project conventions and reuse components where appropriate.
7. Add or update tests for new functionality.
8. Run relevant tests and builds when possible.
9. Summarize changed files, test results, and any unresolved issues.

## Architecture Rules

- Keep frontend, backend, and simulator responsibilities separate.
- The Spring Boot backend is the source of truth for training session state and authorization.
- Use REST for authentication, athlete management, training commands, and simulator ingestion.
- Use WebSockets for real-time monitoring and notifications.
- Persist application data in PostgreSQL.
- Enforce user permissions in the backend, not only in Angular.
- Keep API contracts consistent between components.
- Do not introduce new frameworks or dependencies without explaining why they are needed.

## Application Rules

- Supported roles are COACH and ATHLETE.
- Each Athlete belongs to one Coach.
- Coaches can manage and monitor only their assigned Athletes.
- Athletes can access only their own information.
- A single Athlete cannot have multiple unfinished training sessions simultaneously.
- Both authorized roles can control training sessions.
- Supported training intensities are RESTING, WALKING, JOGGING, and RUNNING.
- IoT measurements include heart rate, speed, distance, and timestamps.
- Heart-rate threshold alerts do not automatically stop a training session.

## Frontend Design

Follow the Graphite & Neon Lime design system:

- Background: `#171B1D`
- Cards: `#292F31`
- Primary accent: `#B6EF55`
- Secondary accent: `#63D9B0`
- Text: `#F7F9F4`

Use reusable SCSS variables and responsive, accessible components.

## Coding and Security

- Prefer clear, readable, maintainable code over unnecessary complexity.
- Never commit passwords, API keys, tokens, or other secrets.
- Validate backend inputs and handle errors consistently.
- Avoid unrelated refactoring.
- Do not remove or overwrite existing code without reviewing its purpose.
- Never commit directly to `main` for feature development.
- Do not create commits or push changes unless explicitly requested.

## AI Collaboration

Use Codex to assist with planning, implementation, testing, and code review.

For substantial tasks, begin with an analysis and proposed plan, not immediate code generation.

Explain important architectural decisions and alternatives so the developers can understand and review the implementation.

Treat AI-generated code as a proposal that must be verified, tested, and reviewed.