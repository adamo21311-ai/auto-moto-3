-- New member role for drivers. Added in its own migration: an enum value cannot be used
-- in the same transaction that creates it.
alter type public.member_role add value if not exists 'driver';
