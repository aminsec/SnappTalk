import { Types } from "mongoose";
import { Conversation as ConversationModel } from "../models/conversatations.model";
import {ErrorResponse } from "../types/response.types";
import { Conversation } from "../types/conversation.types";
import * as jwt from "jsonwebtoken";
import { ProtectedUserInfo } from "../types/user.types";
import { DeadSession } from "../models/dead_sessions.model";
import { User } from "../models/users.model";

export async function validateJWT(token: string): Promise<ProtectedUserInfo | boolean> {
  try {
    //Verifing token in try-catch. If token was not valid, it will go through an error and we handle it with catch
    const userInfo = jwt.verify(token, String(process.env.JWT_SECRET_KEY), { algorithms: ["HS256"] }) as ProtectedUserInfo;

    //Checking if token is not in dead_sessions list and account is in a valid state
    const isTokenIsInDeadSessions = await DeadSession.exists({token: token}).lean();
    const isAccountValid = await User.exists({_id: userInfo._id, deleted_account: false, verified: true}).lean();

    if(isTokenIsInDeadSessions || !isAccountValid){
        return false;
    }

    return userInfo;

  } catch (error) {
        return false;
  }
};

export async function checkUserHasAccessToConversation(conversationId: Types.ObjectId, userId: string): Promise<[Conversation, null] | [null, ErrorResponse]> {
    try {
        const conversation: Conversation | null = await ConversationModel.findOne({
            _id: conversationId,
            members: {
                $in: [new Types.ObjectId(userId)]
            }
        }).lean();

        if(conversation){
            return [conversation, null];
        }else{
            const err: ErrorResponse = {message: "Converstaion not found", state: "failed", type: "not_found"};
            return [null, err];
        }

    } catch (error) {
        console.log(error);
        const err: ErrorResponse = {message: "A system error occurred", state: "failed", type: "system_error"};
        return [null, err];
    }
};