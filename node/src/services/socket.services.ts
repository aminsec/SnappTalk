import { Socket } from "socket.io";
import { Conversation as ConversationModel } from "../models/conversatations.model";
import { ErrorResponse } from "../types/response.types";
import { Server } from "socket.io";
import { getIO, getOnlineUsers } from "../config/websocket";

export async function connectUserToRooms(socket: Socket): Promise<[true, null] | [null, ErrorResponse]> {
    try {
        const userConversations = await ConversationModel.find({members: {$in: [socket.userInfo._id]}}).lean();
        if(userConversations){
            for(let conversation of userConversations){
                socket.join(conversation._id.toString());
            }
        }

        //Removing socket's own room
        socket.rooms.delete(socket.id);

        return [true, null];
    } catch (error) {
        console.log(error);
        const err: ErrorResponse = {message: "A system error occurred", state: "failed", type: "system_error"};
        return [null, err];
    }
};

export async function sendUserStatusToRooms(socket: Socket, status: string): Promise<void> {
    for (let rooms of socket.rooms){
        socket.to(rooms).emit(`status:${status}`, {user_id: socket.userInfo._id});
    }

    return;
};

export function disconnectUser(userId: string){
    const io = getIO();
    const onlineUsers = getOnlineUsers();
    const userSocketId = onlineUsers.get(userId);

    if(!userSocketId){ //If user was disconnected
        return true
    }

    const userSocket = io.sockets.sockets.get(userSocketId);
    if (!userSocket) {
        onlineUsers.delete(userId);
        return true;
    }

    userSocket.disconnect(true);
    return true;
};