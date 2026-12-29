export const VERIFICATION_CODE_LENGTH = 6;
export const AUTH_VALIDATION = {
    newPasswordMinLength: 8,
    passwordMaxLength: 128,
    emailMaxLength: 254,
    nameMaxLength: 80,
    deviceNameMaxLength: 100,
    osVersionMaxLength: 50,
    googleTokenMaxLength: 8192,
    googleSubjectMaxLength: 255,
  } as const;
