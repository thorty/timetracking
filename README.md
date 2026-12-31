# Timetracking App

Pomodoro-based time tracking application with project and todo management.

## Features
- ⏱️ Pomodoro Timer with Focus/Break modes
- 📊 Statistics & Charts (Daily, Weekly, All-Time)
- 📁 Project Management with color coding
- ✅ Todo Management with project assignment
- ⚙️ Customizable Pomodoro Settings
- 🕗 Workingtime tracking (see [application description](doc/application_description.md#workingtime))
- 🎨 Toast Notifications & Error Handling
- 📱 Responsive Design (Mobile & Desktop)

## Tech Stack
- **Frontend:** React 18 + TypeScript + Vite
- **Backend:** FastAPI + SQLAlchemy + SQLite
- **Charts:** Recharts
- **Icons:** Lucide React
- **Styling:** CSS Modules
- **Deployment:** Docker single container (nginx + FastAPI + SQLite)

---

## Local Development

### Prerequisites
- Node.js 20+
- Python 3.11+
- Docker (optional)

### 1. Backend Setup

```bash
cd backend
python3 -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
echo "DATABASE_URL=sqlite:///./timetracking.db" > .env
uvicorn main:app --reload
```

**Access:**
- API: http://localhost:8000
- Docs: http://localhost:8000/docs

**Test:**
```bash
pytest test_main.py test_project_order.py test_worktime.py -v
```

### 2. Frontend Setup

```bash
cd frontend
npm install
echo "VITE_API_URL=http://localhost:8000/api" > .env
npm run dev
```

**Access:** http://localhost:5173

**Test** (Node.js 22.18+):
```bash
npm test
```

---

## Docker (Single Container)

### Quick Start
```bash
# Build Image
docker build -f Dockerfile.single -t timetracking-app:single .

# Run Container
docker run -d \
  --name timetracking \
  -p 8100:80 \
  -v timetracking_data:/app/backend/data \
  --restart unless-stopped \
  timetracking-app:single
```

**Access:**
- App: http://localhost:8100
- API Docs: http://localhost:8100/docs

### Management
```bash
# View Logs
docker logs -f timetracking

# Stop Container
docker stop timetracking && docker rm timetracking

# Remove Volume (reset database)
docker volume rm timetracking-data
```

---

## Deployment

See [DEPLOYMENT-SINGLE.md](doc/DEPLOYMENT-SINGLE.md) for production deployment guide:
- VPS: Hetzner Cloud, DigitalOcean, Netcup
- HTTPS: Let's Encrypt mit Traefik

---

## Development Workflow

For agent-assisted development, start with [AGENTS.md](AGENTS.md).
OpenCode loads the Superpowers plugin configured in `opencode.json`; its skills
provide the development workflow.

## Documentation

- [Application description](doc/application_description.md)
- [Single-container deployment](doc/DEPLOYMENT-SINGLE.md)
- Historical workflows and initial implementation plans are preserved in
  [`doc/archive/`](doc/archive/) and marked as archived background material.

---

## Environment Variables

### Backend (.env)
```env
DATABASE_URL=sqlite:///./timetracking.db
CORS_ORIGINS=http://localhost:5173,http://localhost:5174
LOG_LEVEL=INFO
```

### Frontend (.env)
```env
VITE_API_URL=http://localhost:8000/api
```

---

## License
MIT
