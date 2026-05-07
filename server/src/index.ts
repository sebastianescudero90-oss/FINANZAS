import { createApp } from "./app.js";
import { config } from "./config.js";

const app = createApp({ serveStatic: true });

app.listen(config.port, config.host, () => {
  console.log(`API listening on http://${config.host}:${config.port}`);
});
