import { Router } from "express";
import {
  register,
  login,
  refresh,
  logout,
  logoutAll,
  me,
} from "./auth.controller";

const router: Router = Router();

router.post("/register", register);
router.post("/login", login);
router.post("/refresh", refresh);
router.post("/logout", logout);
router.post("/logout-all", logoutAll);
router.get("/me", me);

export { router as authRouter };