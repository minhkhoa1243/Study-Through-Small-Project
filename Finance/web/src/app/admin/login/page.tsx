"use client";
import { LoginCard, LoginLayout } from "@/components/LoginCard";

export default function AdminLoginPage() {
  return (
    <LoginLayout>
      <LoginCard admin />
    </LoginLayout>
  );
}
