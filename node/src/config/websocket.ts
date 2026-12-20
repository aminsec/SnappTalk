import { Server } from 'socket.io';
import { handleSocketConnection } from '../socket/socket.routes';
import http from "http";
import { authenticateSocket } from "../middlewares/socket.middlewares";
import { connectUserToRooms, sendUserStatusToRooms } from '../services/socket.services';
import { setUserStatus } from '../services/account.services';
import { Types } from "mongoose";

let io: Server; // We declare it moduel-level vairable to pass it other files too
let onlineUsers = new Map<string, string>();  //Tracking users connections

export function initSocket(server: http.Server){
// Socket Setup
  io = new Server(server, {
    cors: {
      origin: ['http://odysse.ir:3000', 'https://odysse.ir', 'http://localhost:3000'], 
      methods: ['GET', 'POST'],
      credentials: true
    }
  });

  console.log("WebSocket server initialized");

  // Attaching middlewares
  io.use(authenticateSocket);
  
  io.on('connection', async (socket) => { 
    //Connecting user to rooms
    const [success, error] = await connectUserToRooms(socket);
    if(error){
      socket.emit("error", {message: error.message});
      return;
    }

    if(success === true){
      //Attaching user id as key and socket id as value to online users map to track user because we can not change socket.id
      onlineUsers.set(socket.userInfo._id.toString(), socket.id);

      //Sending online status to all rooms
      sendUserStatusToRooms(socket, "online");
      await setUserStatus(new Types.ObjectId(socket.userInfo._id.toString()), "online");
      handleSocketConnection(socket, io);

    }else{
      socket.emit("error", {message: "Couldn't connect to rooms"});
      return;
    }
  });
};

export function getIO(): Server {
  if (!io) {
    throw new Error("Socket.io has not been initialized");
  }

  return io;
};

export function getOnlineUsers(): Map<string, string> {
  if (!onlineUsers) {
    throw new Error("OnlineUsers has not been initialized");
  }

  return onlineUsers;
};