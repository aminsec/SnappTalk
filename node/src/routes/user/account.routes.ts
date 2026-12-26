import express from "express";
import * as accountInfoController  from "../../controllers/user/account.controller";
import { check } from 'express-validator';
import { checkThereIsAnyError } from "../../middlewares/errors";
import { globalReg } from "../../utils/regex";
import { upload } from "../../middlewares/multer";
import { handleLogout } from "../../controllers/user/account.controller";

const router = express.Router();

router.get("/", accountInfoController.showUserInfo);
router.put("/", [
  check("username")
    .isString().withMessage("Username must be a string.")
    .trim()
    .toLowerCase()
    .notEmpty().withMessage("Username is required.")
    .isLength({ min: 5, max: 24 }).withMessage("Username must be 5–24 characters.")
    .matches(globalReg.username).withMessage("Only a-z, 0-9, and '_' are allowed."),
  
  check("email")
    .isString().withMessage("Email must be a string.")
    .trim()
    .toLowerCase()
    .notEmpty().withMessage("Email is required.")
    .isEmail().withMessage("Invalid email address."),
  
  check("bio")
  .isString().withMessage("Bio must be a string.")
  .trim()
  .isLength({ max: 254 }).withMessage("Bio must be at most 160 characters long."),

  checkThereIsAnyError
], accountInfoController.updateUserInfo);

router.put("/password", [
  check("old_password")
  .isString().withMessage("Old password must be a string.")
  .notEmpty().withMessage("Old password is required."),

  check("new_password")
  .isString().withMessage("New password must be a string.")
  .notEmpty().withMessage("New password is required.")
  .matches(globalReg.password).withMessage("Password is weak. It must contain at least one uppercase letter, one lowercase letter, one digit, and one special character.")
  .isLength({ min: 6, max: 24 }).withMessage("New password must be 6–24 characters."),

  checkThereIsAnyError
], accountInfoController.updateUserPassword);

router.post("/profile", upload.single("file"), accountInfoController.updateUserProfile);
router.post("/logout", handleLogout);
router.delete("/delete-account", accountInfoController.deleteUserAccount);

export default router;