"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useProfile } from "@/components/app-data";
import { ProfileView } from "@/components/profile-view";
import { Icon, Loading, LoadError, Notice } from "@/components/ui";

function Friend() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const { data, error, mutate } = useProfile(id);
  return (
    <>
      <button type="button" onClick={() => (history.length > 1 ? router.back() : router.push("/ranking"))} className="-mt-2 mb-2 -ml-1 flex min-h-11 items-center font-semibold text-soft">
        <span className="rotate-180"><Icon name="chevron" size={20} /></span>Voltar
      </button>
      {data ? <ProfileView key={data.id} profile={data} />
        : !id || error?.code === "P0001" || error?.code === "22P02" ? <Notice title="Perfil não encontrado"><p>Essa pessoa não está mais em um grupo com você.</p></Notice>
        : error ? <LoadError retry={() => void mutate()} /> : <Loading />}
    </>
  );
}

export default function FriendPage() {
  return <Suspense fallback={<Loading />}><Friend /></Suspense>;
}
