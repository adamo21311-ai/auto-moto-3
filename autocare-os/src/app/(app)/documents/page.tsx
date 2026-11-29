import { PlannedModule } from "@/components/app/planned-module";
import { getI18n } from "@/i18n/server";

export async function generateMetadata() {
  return { title: (await getI18n()).t.nav.documents };
}

export default function Page() {
  return <PlannedModule module="documents" phase={3} />;
}
