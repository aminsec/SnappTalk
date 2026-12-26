import express from "express";
import { handleLogin } from "../../controllers/auth/login.controller";
import { check } from "express-validator";
import { checkThereIsAnyError } from "../../middlewares/errors";
import { globalReg } from "../../utils/regex";
import { requestForgotPasswordLink, handleForgotPasswordToken } from "../../controllers/auth/forgot.controller";
import { handleSignup } from "../../controllers/auth/signup.controller";
import { handleEmailVerification, handleResendEmailVerification } from "../../controllers/auth/email-verification.controller";
const router = express.Router();

router.post("/login", [
    check("email")
    .trim()
    .toLowerCase()
    .isEmail()
    .notEmpty()
    .withMessage("Invalid email address"),
    
    check("password")
    .isString().withMessage("Invalid password value")
    .notEmpty().withMessage("Password is required")
    .matches(globalReg.password).withMessage("Incorrect or weak password"),
    checkThereIsAnyError
], handleLogin);

router.post("/signup", [
    check("email")
    .trim()
    .toLowerCase()
    .isEmail().withMessage("Invalid email address")
    .notEmpty().withMessage("Email is required"),
    
    check("password")
    .isString().withMessage("Invalid password value")
    .notEmpty().withMessage("Password is required")
    .matches(globalReg.password).withMessage("Incorrect or weak password"),

    check("username")
    .isString().withMessage("Username must be a string.")
    .trim()
    .toLowerCase()
    .notEmpty().withMessage("Username is required.")
    .isLength({ min: 5, max: 24 }).withMessage("Username must be 5-24 characters.")
    .matches(globalReg.username).withMessage("Only a-z, 0-9, and '_' are allowed."),

    checkThereIsAnyError
], handleSignup);

router.get("/verify-email/:token", [
    check("token")
    .trim()
    .notEmpty()
    .withMessage("Invalid token"),
    checkThereIsAnyError
], handleEmailVerification);

router.post("/verify-email/resend", [
    check("email")
    .trim()
    .toLowerCase()
    .isEmail()
    .notEmpty()
    .withMessage("Invalid email address"),
    checkThereIsAnyError
], handleResendEmailVerification);

router.post("/forgot-password", [
    check("email")
    .trim()
    .toLowerCase()
    .isEmail()
    .notEmpty()
    .withMessage("Invalid email address"),
    checkThereIsAnyError
], requestForgotPasswordLink);

router.get("/forgot-password/:token", [
    check("token")
    .trim()
    .notEmpty()
    .withMessage("Invalid token"),
    checkThereIsAnyError
], handleForgotPasswordToken);

export default router;