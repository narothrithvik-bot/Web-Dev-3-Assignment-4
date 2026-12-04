# Secure Connect and Communication Platform — Lab 4

A complete Node.js project based on the uploaded Web Dev III Lab 4 brief.

## Features
- Signup and login with bcrypt password hashing
- JWT token creation and verification
- Protected REST API routes
- Role-based access control (user/admin)
- Notes CRUD: create, read, update and delete
- Authenticated real-time chat using Socket.IO
- Online presence and typing indicator
- Node.js EventEmitter events for registration, note creation and chat messages
- Environment configuration with dotenv
- Responsive frontend dashboard

## Technology
Node.js, Express.js, jsonwebtoken, bcrypt, dotenv, Socket.IO and Node.js EventEmitter.

### Database note
To keep the lab within the allowed dependency list, this project uses a small persistent JSON-file database (`data/db.json`) implemented with Node's built-in `fs` module. Data persists after the server restarts. The data layer is isolated in `src/database.js` and can be replaced with MongoDB if your instructor requires it.

## Requirements
- Node.js 18 or newer
- npm

## Setup (macOS / Windows / Linux)

1. Open this project folder in VS Code.
2. Open the terminal in the project folder.
3. Install dependencies:

   ```bash
   npm install
   ```

4. Create your environment file:

   ```bash
   cp .env.example .env
   ```

   On Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

5. Open `.env` and replace `JWT_SECRET` with a long random secret. You may also change the admin email and password.
6. Start the server:

   ```bash
   npm start
   ```

7. Open **http://localhost:5000** in your browser.

The server creates the admin account automatically on first startup using `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`.

## Demo accounts
Admin (default values; change these in `.env` before first run):
- Email: `admin@secureconnect.local`
- Password: `Admin@12345`

You can create a regular user from the Sign up screen.

## API endpoints

All protected routes require this header:

```http
Authorization: Bearer YOUR_JWT_TOKEN
```

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/signup` | Public | Register a user |
| POST | `/api/auth/login` | Public | Log in |
| GET | `/api/auth/me` | JWT | Current user profile |
| GET | `/api/protected` | JWT | Protected sample route |
| GET | `/api/notes` | JWT | List own notes (admin sees all) |
| POST | `/api/notes` | JWT | Create a note |
| PUT | `/api/notes/:id` | Owner/Admin | Update a note |
| DELETE | `/api/notes/:id` | Owner/Admin | Delete a note |
| GET | `/api/admin/users` | Admin | List registered users |

### Example signup request

```http
POST http://localhost:5000/api/auth/signup
Content-Type: application/json

{
  "username": "Victor",
  "email": "victor@example.com",
  "password": "Pass12345"
}
```

### Example create note request

```http
POST http://localhost:5000/api/notes
Authorization: Bearer YOUR_JWT_TOKEN
Content-Type: application/json

{
  "title": "My First Note",
  "content": "This is my first note of Web Dev III."
}
```

## Socket.IO events
Socket connection authentication uses:

```js
io({ auth: { token: jwtToken } });
```

Events:
- Client → Server: `chat:message` with `{ "text": "Hello team" }`
- Client → Server: `chat:typing`
- Server → Client: `chat:message`
- Server → Client: `chat:system`
- Server → Client: `presence:update`
- Server → Client: `chat:typing`

All connected chat clients must present a valid JWT.

## Practical demonstration flow
1. Start the server and show the terminal output.
2. Register a new user.
3. Log in and show the dashboard.
4. Open `/api/protected` with the JWT; show that it returns the protected response.
5. Open `/api/notes` without a token; it should return `401 No token provided`.
6. Create a note in the dashboard and show it in My Notes.
7. Edit and delete the note.
8. Open the project in two browsers (or one normal and one private window), sign in with two users, and demonstrate live chat.
9. Sign in with the admin credentials and open Admin Panel.
10. Show EventEmitter messages in the terminal.

## Security / lab notes
- Passwords are hashed with bcrypt (12 salt rounds); plaintext passwords are never stored.
- JWT tokens are signed with a secret from `.env`.
- Protected routes reject missing, invalid or expired tokens.
- New public signups always receive the `user` role. A user cannot self-assign admin privileges.
- Notes are restricted to their owner, except admins.
- Socket.IO connections require a valid JWT.
- Chat messages are validated and limited to 1,000 characters.
- Do not commit `.env` or real secrets to GitHub.

## Troubleshooting
- `npm: command not found`: install Node.js LTS, then reopen the terminal.
- `EADDRINUSE`: change `PORT` in `.env` or stop the process using port 5000.
- `Invalid or expired token`: sign in again.
- If dependencies fail to install, use a current Node.js LTS version and run `npm install` again.
