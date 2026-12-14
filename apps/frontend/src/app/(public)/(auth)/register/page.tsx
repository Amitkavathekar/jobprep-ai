import AuthCard from "@/components/common/auth";

export default function RegisterPage() {
  return (
    <div className="flex min-h-screen w-full bg-[#07071a]">
      <div className="flex w-full items-center justify-center">
        <AuthCard type="register" />
      </div>
    </div>
  );
}
