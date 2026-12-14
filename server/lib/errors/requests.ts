export function error_input(error: string = "Input ERROR"): Response {
  return Response.json({ error }, { status: 400 });
}
