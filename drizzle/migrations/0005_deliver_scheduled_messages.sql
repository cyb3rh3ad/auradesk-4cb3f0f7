-- lovable-cron-fallback-reviewed: a message must go out at its set minute even when nobody has the app open; the job is armed by a trigger on enqueue and unschedules itself once no unsent rows remain, so it only runs while work is pending
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.deliver_scheduled_messages()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(7412001);

  WITH due AS (
    UPDATE public.scheduled_messages s SET sent = true
    WHERE s.sent = false AND s.scheduled_at <= now()
    RETURNING s.conversation_id, s.sender_id, s.content
  )
  INSERT INTO public.messages (conversation_id, sender_id, content)
  SELECT d.conversation_id, d.sender_id, d.content
  FROM due d
  WHERE public.is_conversation_member(d.conversation_id, d.sender_id);

  IF NOT EXISTS (SELECT 1 FROM public.scheduled_messages WHERE sent = false) THEN
    BEGIN
      PERFORM cron.unschedule('deliver-scheduled-messages');
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.deliver_scheduled_messages() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.arm_scheduled_message_delivery()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(7412001);
  PERFORM cron.schedule('deliver-scheduled-messages', '* * * * *', 'SELECT public.deliver_scheduled_messages()');
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.arm_scheduled_message_delivery() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS arm_scheduled_message_delivery ON public.scheduled_messages;
CREATE TRIGGER arm_scheduled_message_delivery
AFTER INSERT ON public.scheduled_messages
FOR EACH ROW WHEN (NEW.sent = false)
EXECUTE FUNCTION public.arm_scheduled_message_delivery();