"use client";

import { Check, Sparkles, ExternalLink } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import {
  PLAN_LIMITS,
  buildPlanRequestWhatsAppUrl,
  type WorkspacePlan,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

interface PlansDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentPlan?: string | null;
  businessName?: string | null;
  userEmail?: string | null;
}

const ORDERED_PLANS: WorkspacePlan[] = ["FREE", "PRO", "ENTERPRISE"];

export function PlansDialog({
  open,
  onOpenChange,
  currentPlan = "FREE",
  businessName,
  userEmail,
}: PlansDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <BotWtsLogo size={30} />
            <DialogTitle className="text-lg sm:text-xl">
              Planes y Precios · BOT WTS
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs sm:text-sm">
            Elige el plan ideal para tu negocio. Activación rápida por WhatsApp con soporte de tuappideal.store.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          {ORDERED_PLANS.map((planId) => {
            const plan = PLAN_LIMITS[planId];
            const isCurrent = currentPlan === planId;
            const waUrl = buildPlanRequestWhatsAppUrl({
              planLabel: `${plan.label} (${plan.priceLabel}${plan.periodLabel === "7 días" ? "" : ` ${plan.periodLabel}`})`,
              businessName,
              userEmail,
            });

            return (
              <div
                key={plan.id}
                className={cn(
                  "relative flex flex-col rounded-2xl border p-4 sm:p-5 transition-shadow",
                  plan.popular
                    ? "border-blue-600 bg-blue-50/30 shadow-sm ring-1 ring-blue-600/20"
                    : "border-slate-200 bg-white"
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-sm font-bold text-slate-900">
                    {plan.label}
                  </span>
                  {plan.popular && (
                    <Badge className="bg-blue-600 text-white border-0 text-[10px] gap-1">
                      <Sparkles className="h-2.5 w-2.5" />
                      Recomendado
                    </Badge>
                  )}
                  {isCurrent && !plan.popular && (
                    <Badge variant="secondary" className="text-[10px]">
                      Tu plan actual
                    </Badge>
                  )}
                </div>

                {isCurrent && plan.popular && (
                  <div className="mb-1">
                    <Badge variant="success" className="text-[10px]">
                      Tu plan actual
                    </Badge>
                  </div>
                )}

                <div className="flex items-baseline gap-1 mt-1">
                  <span className="text-3xl font-extrabold tracking-tight text-slate-900">
                    {plan.priceLabel}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {plan.periodLabel}
                  </span>
                </div>

                <p className="text-xs text-slate-500 mt-2 min-h-[34px]">
                  {plan.description}
                </p>

                <ul className="mt-4 space-y-2.5 flex-1">
                  {plan.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2 text-xs text-slate-700"
                    >
                      <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-5 pt-3 border-t border-slate-100">
                  {planId === "FREE" ? (
                    <div className="w-full min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center text-xs font-medium text-slate-500 flex items-center justify-center">
                      {isCurrent ? "Plan de prueba activo" : "Incluido al registrarte"}
                    </div>
                  ) : (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={cn(
                        "w-full min-h-10 inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
                        plan.popular
                          ? "bg-blue-600 text-white hover:bg-blue-700"
                          : "bg-slate-900 text-white hover:bg-slate-800"
                      )}
                    >
                      <BotWtsLogo size={16} variant="mono" />
                      Activar Plan
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
