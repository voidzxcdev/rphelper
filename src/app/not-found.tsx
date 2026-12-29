import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-full items-center justify-center bg-[#100e0b] px-6 text-stone-100">
      <div className="max-w-md text-center">
        <h1 className="font-heading text-3xl">Документ не найден</h1>
        <p className="mt-3 text-sm text-stone-400">
          Такого закона нет в базе Rockford. Вернитесь к списку документов или воспользуйтесь поиском.
        </p>
        <Link href="/" className="mt-6 inline-block text-amber-200 hover:underline">
          К законодательной базе
        </Link>
      </div>
    </div>
  );
}
