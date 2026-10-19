import { TriadError, TriadErrorKind } from "@/errors/triad_error";

/** A database-create rejection for which we verified that no auth user exists. */
export class SupabaseTestUserCreationRejectedError extends TriadError {
  constructor() {
    super(
      "Supabase rejected default test-user creation with a database error; verified that no user was created.",
      TriadErrorKind.External,
    );
  }
}
