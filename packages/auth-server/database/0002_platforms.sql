-- Match the platform IDs sent by the Expo client on new installations.
INSERT INTO public.platforms (id, code) OVERRIDING SYSTEM VALUE
VALUES (1, 'android'), (2, 'ios'), (3, 'web');

ALTER TABLE public.platforms ALTER COLUMN id RESTART WITH 4;
