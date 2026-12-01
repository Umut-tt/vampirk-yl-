import { notFound } from "next/navigation";
import FxDemoClient from "./FxDemoClient";

export default function FxDemoPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <FxDemoClient />;
}
