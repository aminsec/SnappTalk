import { getRabbitChannel } from "../config/rabbitmq";
import { ErrorResponse } from "../types/response.types";

export async function queueMessage(routingKey: string, message: any): Promise<[boolean, null] | [null, ErrorResponse]> {
    try {
        const channel = getRabbitChannel();
    
        channel.sendToQueue(routingKey, Buffer.from(JSON.stringify(message)), {
            persistent: true, // survive broker restart
        });
        
        await channel.waitForConfirms(); // Wait for the broker to confirm that the message has been received and stored
        return [true, null];

    } catch (error) {
        console.error(`Error queueing message with routing key: ${routingKey}:`, error);
        const err: ErrorResponse = {message: `Failed to queue message to ${routingKey}`, state: "failed", type: "system_error",};
        return [null, err];
    }
};