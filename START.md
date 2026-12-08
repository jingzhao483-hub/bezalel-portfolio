Node.js 24. From this directory run:

    npm ci
    npm run build
    node scripts/build-desktop.mjs
    PORT=4177 node server.mjs

Desktop: http://localhost:4177/desktop.html
Mobile: http://localhost:4177/index.html
The server initializes an empty SQLite database. Mini program preview: miniprogram/.
