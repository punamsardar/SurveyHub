# SurveyHub

A MERN feedback and survey platform with role-based administration, respondent workflows, survey publishing, and response summaries.

## Structure

- `backend/`: Express API, Mongoose models, authentication, route controllers, and middleware.
- `frontend/`: Vite/React UI, Tailwind styling, auth context, layouts, and pages.

## Setup

1. Install dependencies:
   ```powershell
   npm run install:all
   ```
2. Copy `backend/.env.example` to `backend/.env` and set `MONGODB_URI` and `JWT_SECRET`. Set `GROQ_API_KEY` to enable AI question generation.
   - If `MONGODB_URI` is omitted, the backend starts a temporary local MongoDB instance for development.
3. Seed a controlled admin account:
   ```powershell
   npm run seed
   ```
4. Run the application:
   ```powershell
   npm run dev
   ```

Frontend: `http://localhost:5173`

API: `http://localhost:5000/api`

Default seeded admin values:

- Email: `admin@example.com`
- Password: `Admin@123`

Change these values in `backend/.env` before seeding.

## API flow

- Authentication endpoints issue JWTs; Axios attaches the token automatically.
- Admin endpoints verify the server-side user role and survey ownership.
- Respondent submissions are validated against the survey and protected by both application checks and a compound MongoDB unique index.
- The results endpoint returns only aggregate choice-question data and never exposes respondent answers.
