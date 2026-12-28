import "./config/resender";
import { connectRabbitMQ, registerConsumer, closeRabbitMQ } from "./config/rabbitmq";
import { startEmailConsumer } from "./workers/email";

registerConsumer(startEmailConsumer); // before connecting
await connectRabbitMQ().catch(() => {}); // retries in the background

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await closeRabbitMQ();
    process.exit(0);
  });
}