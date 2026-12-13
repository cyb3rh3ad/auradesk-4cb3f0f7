CREATE OR REPLACE FUNCTION public.set_chat_clearance(_conversation uuid, _hours integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_use_conversation(_conversation) THEN
    RAISE EXCEPTION 'Not a member of this chat';
  END IF;
  IF _hours IS NOT NULL AND _hours NOT IN (24, 72, 168) THEN
    RAISE EXCEPTION 'Unknown timer';
  END IF;
  UPDATE public.conversations
     SET clear_after_hours = _hours, clear_from = NULL
   WHERE id = _conversation;
END $$;

COMMENT ON COLUMN public.conversations.clear_from IS 'DEPRECATED: the timer covers all unsaved messages; always NULL';