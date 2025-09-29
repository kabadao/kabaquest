# Project Overview

This is a full-stack application with a Vite + React frontend, an Express backend, and Soroban (Stellar) smart contracts. The application uses `passkey-kit` for passkey authentication and `drizzle-orm` for database interactions. The project is well-structured, with separate directories for the client, server, and contracts.

## Building and Running

### Prerequisites

- Node.js >= 18
- Bun >= 1.0
- Docker (optional, for running Postgres)

### Initial Setup

1.  Clone the repository with submodules:
    ```bash
    git clone --recurse-submodules <your-repo-url>
    ```
2.  Install dependencies:
    ```bash
    bun install
    ```
3.  Create a `.env` file from the example:
    ```bash
    cp .env.example .env
    ```
4.  Start the database (if using Docker):
    ```bash
    docker compose up -d db
    ```
5.  Run database migrations and seeding:
    ```bash
    bun run db:migrate
    bun run db:seed
    ```

### Development

To run the application in development mode, use the following command:

```bash
bun run dev
```

This will start the Express server and the Vite development server. The application will be available at `http://localhost:5000`.

### Production

To build the application for production, use the following command:

```bash
bun run build
```

This will create a `dist` directory with the built client and server files.

To start the application in production mode, use the following command:

```bash
bun run start
```

## Development Conventions

- The project uses TypeScript for both the frontend and backend.
- The database schema is defined in the `shared/schema.ts` file.
- The backend uses an Express server with a custom logging middleware.
- The frontend is a React application built with Vite.
- The smart contracts are written in Rust using the Soroban SDK.
- The project uses `passkey-kit` for passkey authentication.
- The project uses `drizzle-orm` for database interactions.
- The project uses `bun` as the package manager.
