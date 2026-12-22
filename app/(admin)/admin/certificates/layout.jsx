import { Toaster } from "@/components/ui/sonner"

export default function CertificatesLayout({ children }) {
  return (
    <>
      {children}
      <Toaster position="bottom-right" richColors closeButton />
    </>
  )
}
