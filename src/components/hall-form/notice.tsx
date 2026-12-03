export function Notice({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="status" className="bg-success-soft text-success rounded-md px-3 py-2 text-sm">
      {message}
    </p>
  );
}
