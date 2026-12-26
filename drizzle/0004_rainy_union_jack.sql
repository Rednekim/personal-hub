CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "account_provider_account_idx" ON "account" USING btree ("provider_id","account_id");--> statement-breakpoint
CREATE INDEX "expense_import_id_idx" ON "expense" USING btree ("import_id");--> statement-breakpoint
CREATE INDEX "notification_log_reminder_id_idx" ON "notification_log" USING btree ("reminder_id");--> statement-breakpoint
CREATE INDEX "notification_log_alert_id_idx" ON "notification_log" USING btree ("alert_id");--> statement-breakpoint
CREATE INDEX "reminder_user_active_due_idx" ON "reminder" USING btree ("user_id","due_at") WHERE "reminder"."status" = 'active';--> statement-breakpoint
CREATE INDEX "reminder_alert_user_trigger_idx" ON "reminder_alert" USING btree ("user_id","trigger_at");--> statement-breakpoint
CREATE INDEX "reminder_alert_reminder_id_idx" ON "reminder_alert" USING btree ("reminder_id");--> statement-breakpoint
CREATE INDEX "reminder_attachment_user_created_idx" ON "reminder_attachment" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");