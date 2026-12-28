import amqp, { type ChannelModel, type ConfirmChannel } from "amqplib";
import { EMAIL_QUEUE } from "../constants/queue";
type Consumer = (ch: ConfirmChannel) => Promise<void>;

const RABBITMQ_URL = process.env.RABBITMQ_URL;
const RECONNECT_DELAY_MS = 5000;

if (!RABBITMQ_URL) {
  throw new Error("RABBITMQ_URL is not defined");
}

let connection: ChannelModel | null = null;
let channel: ConfirmChannel | null = null;
let connecting: Promise<void> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let isShuttingDown = false;
const consumers: Consumer[] = [];

export function connectRabbitMQ(): Promise<void> {
  if (connecting) return connecting;

  connecting = (async () => {
    let conn: ChannelModel | null = null;
    try {
      conn = await amqp.connect(RABBITMQ_URL!);
      conn.on("error", (err) => console.error("RabbitMQ connection error:", err));
      conn.on("close", () => {
        channel = null;
        connection = null;
        scheduleReconnect();
      });

      //Configuring a channel
      const ch = await conn.createConfirmChannel();

      ch.on("error", (err) => console.error("RabbitMQ channel error:", err));
      ch.on("return", (msg) => {
          console.error(
              "Unroutable message:",
              msg.fields.routingKey
          );
      });

      ch.on("close", () => {
        channel = null;
        // close the connection too, so everything is rebuilt
        if (!isShuttingDown) conn?.close().catch(() => {});
      });

      await setupQueues(ch, EMAIL_QUEUE);
      
      for (const consumer of consumers) {
        await consumer(ch)
      };

      connection = conn;
      channel = ch;
      console.log("Connected to RabbitMQ");

    } catch (error) {
      console.error("Failed to connect to RabbitMQ:", error);
      await conn?.close().catch(() => {});
      scheduleReconnect();
      throw error;

    } finally {
      connecting = null;
    }
  })();

  return connecting;
};

function scheduleReconnect(): void {
  if (isShuttingDown || reconnectTimer) return; // only one timer at a time

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectRabbitMQ().catch(() => {}); // already logged and rescheduled
  }, RECONNECT_DELAY_MS);
};

async function setupQueues(ch: ConfirmChannel, queue: string): Promise<void> {
  await ch.assertQueue(`${queue}.dlq`, { durable: true });
  await ch.assertQueue(queue, {
    durable: true,
    arguments: {
      "x-queue-type": "quorum",
      "x-delivery-limit": 3,
      "x-dead-letter-exchange": "",
      "x-dead-letter-routing-key": `${queue}.dlq`,
    },
  });
};

export function getRabbitChannel(): ConfirmChannel {
  if (!channel) throw new Error("RabbitMQ channel is not initialized");
  return channel;
};

export function registerConsumer(consumer: Consumer): void {
  consumers.push(consumer);
}

export async function closeRabbitMQ(): Promise<void> {
  isShuttingDown = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  await channel?.close();
  await connection?.close();
  channel = null;
  connection = null;
};