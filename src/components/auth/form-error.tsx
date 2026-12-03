export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="bg-danger-soft text-danger rounded-md px-3 py-2 text-sm">
      {message}
    </p>
  );
}
