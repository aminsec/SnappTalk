import { Request, Response, NextFunction } from "express";
import { validateJWT } from "../utils/validate";
import { ProtectedUserInfo } from "../types/user.types";

//A middleware to validate JWT token
export default async function verifyAuth(req: Request, resp: Response, next: NextFunction){
  //Redirecting to /login if token is not found
  if(!req.cookies.token){
    resp.redirect("/login");
    return;
  }

  const token = req.cookies.token;
  const result = await validateJWT(token); //returns false if invalid and userInfo if valid

  if(result === false){
    resp.redirect("/login");
    return;
  }

  req.userInfo = result as ProtectedUserInfo;
  next();
};