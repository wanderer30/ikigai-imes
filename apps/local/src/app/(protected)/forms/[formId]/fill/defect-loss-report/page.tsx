import { redirect } from "next/navigation";

/** The Defect Loss Report opens from PMB Report Defect on the Assembly page. */
export default function DefectLossReportFillPage() {
  redirect("/forms/assembly");
}
