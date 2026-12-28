import "./config/resender";
import { connectRabbitMQ, registerConsumer, closeRabbitMQ } from "./config/rabbitmq";
import { emailConsumer } from "./workers/email";

registerConsumer(emailConsumer); // before connecting
await connectRabbitMQ().catch(() => {}); // retries in the background

//Graceful shutdown 
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await closeRabbitMQ();
    process.exit(0);
  });
}