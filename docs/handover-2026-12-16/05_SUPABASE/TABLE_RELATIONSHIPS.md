# Table relationships

Foreign keys (from the live-equivalent schema). `ON DELETE` behaviour as shown.

| From table | Constraint | Definition |
|---|---|---|
| `affiliate_commissions` | `affiliate_commissions_affiliateId_fkey` | `FOREIGN KEY ("affiliateId") REFERENCES affiliates(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `affiliate_commissions` | `affiliate_commissions_subscriptionId_fkey` | `FOREIGN KEY ("subscriptionId") REFERENCES teacher_subscriptions(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `affiliate_payouts` | `affiliate_payouts_affiliateId_fkey` | `FOREIGN KEY ("affiliateId") REFERENCES affiliates(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `affiliates` | `affiliates_userId_fkey` | `FOREIGN KEY ("userId") REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `auth_sessions` | `auth_sessions_userId_fkey` | `FOREIGN KEY ("userId") REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `class_sessions` | `class_sessions_postId_fkey` | `FOREIGN KEY ("postId") REFERENCES market_posts(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `market_posts` | `market_posts_teacherId_fkey` | `FOREIGN KEY ("teacherId") REFERENCES teacher_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `password_reset_tokens` | `password_reset_tokens_userId_fkey` | `FOREIGN KEY ("userId") REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `post_chat_messages` | `post_chat_messages_chatId_fkey` | `FOREIGN KEY ("chatId") REFERENCES post_chats(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `post_chats` | `post_chats_postId_fkey` | `FOREIGN KEY ("postId") REFERENCES market_posts(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `post_chats` | `post_chats_subscriptionId_fkey` | `FOREIGN KEY ("subscriptionId") REFERENCES teacher_subscriptions(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `post_enrollments` | `post_enrollments_postId_fkey` | `FOREIGN KEY ("postId") REFERENCES market_posts(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `request_responses` | `request_responses_postId_fkey` | `FOREIGN KEY ("postId") REFERENCES market_posts(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `request_responses` | `request_responses_requestId_fkey` | `FOREIGN KEY ("requestId") REFERENCES student_requests(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `teacher_payouts` | `teacher_payouts_teacherId_fkey` | `FOREIGN KEY ("teacherId") REFERENCES teacher_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `teacher_profiles` | `teacher_profiles_affiliateId_fkey` | `FOREIGN KEY ("affiliateId") REFERENCES affiliates(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `teacher_subscriptions` | `teacher_subscriptions_teacherId_fkey` | `FOREIGN KEY ("teacherId") REFERENCES teacher_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE` |

## Logical links that have no foreign key
These columns reference `users.id`, but **no FK constraint enforces it**. Integrity is kept by the server code. Keep this in mind before deleting users:
- `teacher_profiles.userId` (unique)
- every `teacherUserId`, `studentUserId` and `affiliateUserId` column
- `markedById`, `recordedById`, `reviewedById`, `uploadedById`
- `notifications.recipientUserId`, `audit_logs.actorUserId`
- `class_sessions.teacherId`, `post_enrollments.teacherId`, `post_chats.teacherId`, `request_responses.teacherId` and `affiliate_commissions.teacherId`. These point to `teacher_profiles.id` the same way: by value only, with no FK.

## Entity overview (logical)
```
users 1─0..1 teacher_profiles 1─* market_posts 1─* post_enrollments *─1 users(student)
                │                     │            1─* post_chats 1─* post_chat_messages
                │                     │            1─* class_sessions
                │                     └──────────── 1─* request_responses *─1 student_requests *─1 users(student)
                ├─* teacher_subscriptions 1─0..1 affiliate_commissions
                ├─* teacher_payouts
                └─0..1 affiliates (via teacher_profiles.affiliateId)
users 1─0..1 affiliates 1─* affiliate_commissions, 1─* affiliate_payouts
users 1─* auth_sessions, password_reset_tokens, notifications(recipientUserId)
```
Denormalised owner columns (`teacherUserId`, `studentUserId`, `affiliateUserId`) exist on child tables so RLS policies can check ownership without joins.
