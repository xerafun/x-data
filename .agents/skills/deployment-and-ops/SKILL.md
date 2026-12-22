---
name: deployment-and-ops
description: "Guidelines for container builds, local operations, and health verification of the X-Data service."
---

# Deployment and Operations

This document defines generic operating procedures for running and verifying the X-Data service.

---

## 1. Repository Boundaries

1. **Application Code (`x-data`)**:
   - Focuses strictly on application logic, automated tests, and `Dockerfile` definitions.
   - Contains zero production server credentials, SSH aliases, or private gateway configurations.
2. **Infrastructure & Rollout**:
   - Manage production Nginx configs, TLS certificates, `.env` secrets, and rollout scripts in a separate private repository or deployment environment.

---

## 2. Container Build & Local Rollout

```bash
# Build and start using Docker Compose
docker compose --env-file .env.local up -d --build

# Check container status and logs
docker compose ps
docker compose logs -f --tail=100
```

GitHub Actions (`docker-publish.yml`) is retained as a manual `workflow_dispatch` build option for publishing container images to GHCR.

---

## 3. Verifying Service Health

```bash
# Check local service health endpoint
curl -s http://localhost:8080/api/health

# Verify gateway response over HTTPS
curl -sI https://your-domain.example/
```

---

## Language Policy

> **All content in `.agents/` directory MUST be written in English.**
> This ensures consistency and optimal AI comprehension.
