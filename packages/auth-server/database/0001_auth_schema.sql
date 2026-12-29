CREATE TABLE public.users (
  id uuid NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
  deletion_requested_at timestamp with time zone,
  CONSTRAINT users_pkey PRIMARY KEY (id)
);

CREATE TABLE public.user_emails (
  id uuid NOT NULL,
  user_id uuid NOT NULL,
  email text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT user_emails_pkey PRIMARY KEY (id),
  CONSTRAINT user_emails_email_key UNIQUE (email),
  CONSTRAINT user_emails_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id)
);

CREATE TABLE public.user_passwords (
  user_id uuid NOT NULL,
  password_hash text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT user_passwords_pkey PRIMARY KEY (user_id),
  CONSTRAINT user_passwords_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id)
);

CREATE TABLE public.user_phones (
  id uuid NOT NULL,
  user_id uuid NOT NULL,
  phone character varying(16) NOT NULL,
  verified_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT user_phones_pkey PRIMARY KEY (id),
  CONSTRAINT user_phones_phone_e164_key UNIQUE (phone),
  CONSTRAINT user_phones_e164_check CHECK (((phone)::text ~ '^\+[1-9][0-9]{1,14}$'::text)),
  CONSTRAINT user_phones_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id)
);

CREATE TABLE public.user_providers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  provider character varying(50) NOT NULL,
  provider_user_id character varying(255) NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  provider_email character varying(254),
  CONSTRAINT user_providers_pkey PRIMARY KEY (id),
  CONSTRAINT user_providers_provider_user_id_key UNIQUE (provider, provider_user_id),
  CONSTRAINT user_providers_user_provider_key UNIQUE (user_id, provider),
  CONSTRAINT user_providers_provider_check CHECK ((((provider)::text = lower(TRIM(BOTH FROM provider))) AND ((provider)::text <> ''::text))),
  CONSTRAINT user_providers_provider_user_id_check CHECK ((TRIM(BOTH FROM provider_user_id) <> ''::text)),
  CONSTRAINT user_providers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE
);

CREATE TABLE public.platforms (
  id smallint GENERATED ALWAYS AS IDENTITY NOT NULL,
  code text NOT NULL,
  CONSTRAINT platforms_pkey PRIMARY KEY (id),
  CONSTRAINT platforms_code_key UNIQUE (code),
  CONSTRAINT platforms_code_check CHECK ((code = ANY (ARRAY['ios'::text, 'android'::text, 'web'::text])))
);

CREATE TABLE public.devices (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  -- Preserve the spelling used by the existing device queries.
  intallation_id text NOT NULL,
  platform_id smallint NOT NULL,
  detail json,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT devices_pkey PRIMARY KEY (id),
  CONSTRAINT devices_device_token_hash_key UNIQUE (intallation_id),
  CONSTRAINT devices_platform_id_fkey FOREIGN KEY (platform_id) REFERENCES public.platforms(id) ON DELETE RESTRICT
);

CREATE TABLE public.auth_sessions (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  token_hash text NOT NULL,
  user_id uuid NOT NULL,
  device_id bigint NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  revoked_at timestamp with time zone,
  CONSTRAINT auth_sessions_pkey PRIMARY KEY (id),
  CONSTRAINT auth_sessions_token_hash_key UNIQUE (token_hash),
  CONSTRAINT auth_sessions_expiry_check CHECK ((expires_at > created_at)),
  CONSTRAINT auth_sessions_token_hash_length_check CHECK ((length(token_hash) = 64)),
  CONSTRAINT auth_sessions_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.devices(id) ON DELETE CASCADE,
  CONSTRAINT auth_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE
);

CREATE TABLE public.sent_codes (
  id uuid NOT NULL,
  hash_code text NOT NULL,
  expire_after timestamp without time zone NOT NULL,
  used boolean DEFAULT false NOT NULL,
  identifier text NOT NULL,
  device_id integer NOT NULL,
  type text NOT NULL,
  updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  payload json,
  CONSTRAINT sent_codes_pkey PRIMARY KEY (id)
);

CREATE TABLE public.apis (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  method text NOT NULL,
  path text NOT NULL,
  policy json,
  CONSTRAINT apis_pkey PRIMARY KEY (id),
  CONSTRAINT apis_method_path_unique UNIQUE (method, path),
  CONSTRAINT apis_method_path_nonempty_check CHECK (((length(TRIM(BOTH FROM method)) > 0) AND (length(TRIM(BOTH FROM path)) > 0)))
);

CREATE INDEX devices_platform_id_idx ON public.devices (platform_id);
CREATE INDEX auth_sessions_user_id_idx ON public.auth_sessions (user_id);
CREATE INDEX auth_sessions_device_id_idx ON public.auth_sessions (device_id);
CREATE INDEX user_phones_user_id_idx ON public.user_phones (user_id);
