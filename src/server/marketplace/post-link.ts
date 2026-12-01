import { getAuth } from "../web/session";
import { teacherForUser } from "./service";

/** Where "Post a class" should take the current visitor. */
export async function postClassHref() {
  const auth = await getAuth();
  if (!auth) return `/signup/teacher?next=${encodeURIComponent("/t/posts?new=1")}`;
  const teacher = await teacherForUser(auth.user.id);
  return teacher ? "/t/posts?new=1" : "/teach";
}
