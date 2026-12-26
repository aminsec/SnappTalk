import express from "express";
import * as membersInfoController  from "../../controllers/members/info.controller";
import { check } from "express-validator";
import { globalReg } from "../../utils/regex";
import { checkThereIsAnyError } from "../../middlewares/errors";
const router = express.Router();

router.get("/:userid/info", [
    check("userid")
    .isString().withMessage("Invalid input type")
    .trim()
    .notEmpty().withMessage("userid is required.")
    .custom(value => /^[0-9a-fA-F]{24}$/.test(value)).withMessage("Invalid userid"), //Checks exact objectId
    checkThereIsAnyError
],membersInfoController.showMemberInfo);

router.get("/:username/search", [
    check("username")
    .isString().withMessage("Invalid input type")
    .trim()
    .toLowerCase()
    .notEmpty().withMessage("username is required.")
    .matches(globalReg.username).withMessage("Invalid username"),
    checkThereIsAnyError
],membersInfoController.showSearchedMember);

export default router;