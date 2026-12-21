# React + Vite

## PWA and offline tasks

The production build includes a web app manifest, install icons, and a service worker that precaches the app shell and production assets. Serve the deployed app over HTTPS (localhost is allowed for development) for installation and service worker support.

After signing in, task data is cached per account in IndexedDB. While offline, task creates, edits, completions, and deletions are queued locally and sent to the API when connectivity returns. The backend must have migration `003_todo_client_id.sql` applied before queued creates can sync; run `npm run migrate` from the `backend` directory during deployment.

The login form's “Ghi nhớ tôi” option keeps the signed-in session valid for 30 days; without it, the token expires after one day.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
