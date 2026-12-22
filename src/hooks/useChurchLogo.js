import { useEffect, useState } from "react";
import { useUser } from "@/hooks/useUser";
import { defaultLogoUrl } from "@/lib/backgrounds";
import { watchLogo } from "@/lib/logoFile";

// The church logo for idle and "logo" screens: the profile's, else the one
// shipped with the app — also when the profile's file is gone (it drew an
// empty black screen; DEZ-371). The profile's cached copy (useUser) paints it
// before the database answers; Configurações › Igreja changes it in every window.
export function useChurchLogo() {
    const user = useUser();
    const [gone, setGone] = useState("");
    let url = user?.logo_url;
    // No profile read yet, nor cached: the copy older versions kept.
    if (!user) try { url = localStorage.getItem("idleLogoUrl"); } catch { /* the shipped one */ }
    useEffect(() => (url ? watchLogo(url, setGone) : undefined), [url]);
    return (url !== gone && url) || defaultLogoUrl();
}
