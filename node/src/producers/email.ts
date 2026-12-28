import { getRabbitChannel } from "../config/rabbitmq";
import { ErrorResponse } from "../types/response.types";

export async function queueMessage(exchangeName = "", routingKey: string, message: any): Promise<[true, null] | [null, ErrorResponse]> {
    try {
        const channel = getRabbitChannel();
        const content = Buffer.from(JSON.stringify(message));

        await new Promise<void>((resolve, reject) => {
            channel.publish(exchangeName, routingKey, content, {persistent: true, mandatory: true}, //mandatory: true message will be return if it cannot be routed to a queue instead of being dropped
                (err) => {
                    //Handling ACK or NACK from RabbitMQ
                    if (err) {
                        reject(err);
                    } else {
                        resolve();
                    }
                }
            );
        });

        return [true, null];

    } catch (error) {
        console.error(`Error queueing message with routing key: ${routingKey}:`, error);
        const err: ErrorResponse = {message: `Failed to queue message to ${routingKey}`, state: "failed", type: "system_error"};

        return [null, err];
    }
};