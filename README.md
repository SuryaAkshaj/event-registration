# 🎓 EventHub — College Event Management Platform

A production-ready, full-stack Event Creation & RSVP Management System built for academic institutions.

## ✨ Features
- **3 User Roles**: Admin, Organizer, Participant
- **Multi-College Support**: Public, College-Only, and Invited-Colleges event visibility
- **Event Categories**: Hackathon, Workshop, Seminar, Competition, Meetup
- **Paid & Free Events** with Razorpay payment integration
- **QR Code Tickets** generated on registration
- **Waitlist System** — auto-promotes when a spot opens
- **Organizer Dashboard** with analytics, attendee list, CSV export
- **AI Event Description** generator (OpenAI GPT-3.5)
- **Email Notifications** (confirmation + reminders)
- **Admin Panel** — college management, user management, event moderation
- **JWT + Google OAuth** authentication
- **Docker** ready

---

## 🛠️ Tech Stack

| Layer | Tech |
|--------|------|
| Frontend | Next.js 14, Tailwind CSS, ShadCN UI, TanStack Query |
| Backend | Express.js, TypeScript, Passport.js |
| Database | PostgreSQL via Prisma ORM |
| Auth | JWT (access + refresh tokens) + Google OAuth2 |
| Payments | Razorpay |
| Email | Nodemailer (Gmail SMTP) |
| AI | OpenAI GPT-3.5 (optional) |
| Deploy | Docker + Docker Compose |

---

## 🚀 Quick Start (Local Dev)

### Prerequisites
- Node.js 20+
- PostgreSQL 14+
- npm or yarn

### 1. Clone & Setup

```bash
git clone <repo-url>
cd FSD-project
```

### 2. Backend Setup

```bash
cd backend
cp .env.example .env
# Fill in your values in .env

npm install
npx prisma db push        # Create tables
npm run db:seed           # Seed sample data
npm run dev               # Starts on http://localhost:4000
```

### 3. Frontend Setup (new terminal)

```bash
cd frontend
cp .env.local.example .env.local
# Fill in values

npm install
npm run dev               # Starts on http://localhost:3000
```

---

## 🐳 Docker (Production)

```bash
# Copy env file and fill values
cp backend/.env.example .env

# Build & run
docker-compose up --build -d

# Run migrations + seed
docker-compose exec backend npx prisma migrate deploy
docker-compose exec backend npm run db:seed
```

Services:
- Frontend: http://localhost:3000
- Backend API: http://localhost:4000
- PostgreSQL: localhost:5432

---

## 🔑 Environment Variables

### Backend (`backend/.env`)

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` | Secret for access token signing |
| `JWT_REFRESH_SECRET` | Secret for refresh token signing |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `SMTP_USER` | Gmail address for emails |
| `SMTP_PASS` | Gmail App Password |
| `RAZORPAY_KEY_ID` | Razorpay test key ID |
| `RAZORPAY_KEY_SECRET` | Razorpay test key secret |
| `OPENAI_API_KEY` | OpenAI key (optional, for AI descriptions) |
| `FRONTEND_URL` | E.g. `http://localhost:3000` |

### Frontend (`frontend/.env.local`)

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_API_URL` | Backend URL, e.g. `http://localhost:4000` |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Razorpay public key |

---

## 👤 Demo Credentials (after seeding)

| Role | Email | Password |
|---|---|---|
| Admin | admin@eventhub.com | admin123 |
| Organizer | organizer@iit.ac.in | org123 |
| Participant | student@bits.ac.in | user123 |

---

## 📁 Folder Structure

```
FSD-project/
├── backend/
│   └── src/
│       ├── controllers/   (auth, events, registrations, payments, tickets, misc)
│       ├── routes/        (auth, events, registrations, payments, tickets, colleges, users, admin)
│       ├── middleware/    (authMiddleware, errorHandler, rateLimiter)
│       ├── services/      (emailService, qrService)
│       ├── config/        (prisma, passport)
│       └── utils/         (jwt, helpers, logger, seed)
├── frontend/
│   └── src/
│       ├── app/           (Next.js App Router pages)
│       ├── components/    (layout: Navbar, QueryProvider)
│       └── lib/           (api client, auth context, utils)
├── prisma/
│   └── schema.prisma      (8-table schema)
├── docker-compose.yml
└── README.md
```

---

## 📡 API Endpoints

| Method | Path | Auth |
|---|---|---|
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| GET | `/api/auth/google` | Public |
| GET | `/api/events` | Public |
| GET | `/api/events/:slug` | Public |
| POST | `/api/events` | Organizer |
| POST | `/api/events/:id/register` | Participant |
| GET | `/api/registrations/my` | Participant |
| POST | `/api/payments/create-order` | Participant |
| POST | `/api/payments/verify` | Participant |
| POST | `/api/attendance/scan` | Organizer |
| GET | `/api/admin/analytics` | Admin |
