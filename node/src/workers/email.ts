import type { ConfirmChannel } from "amqplib";
import { sendEmailMessage } from "../types/brokers.messages.types";
import { sendEmail } from "../providers/email";
import { EMAIL_QUEUE } from "../constants/queue";

export async function startEmailConsumer(channel: ConfirmChannel): Promise<void> {
  await channel.prefetch(5);

  await channel.consume(EMAIL_QUEUE, async (msg) => {
    if (!msg) return;

    let job: sendEmailMessage;
    
    try {
      job = JSON.parse(msg.content.toString());
    } catch (error) {
      console.error("Invalid job:", error);
      channel.reject(msg, false); // to the DLQ
      return;
    }

    try {
      const [, error] = await sendEmail(job.to, job.subject, job.template, job.parameters);
      if (error) throw new Error(error.message);
      channel.ack(msg);
    } catch (error) {
      console.error("Email send failed:", error);
      channel.reject(msg, true); // counts towards the limit
    }
  });
}