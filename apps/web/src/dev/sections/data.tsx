"use client";

import { useState } from "react";
import { BookOpen, FolderKanban, MapPin, ReceiptText, Users, Wallet } from "lucide-react";
import { formatTaka } from "@big-brain/shared";
import { Button, Gauge, SegmentBar, StatCard, StatusTag } from "@big-brain/ui";
import { Specimen, States } from "../specimen";

// Specimens for packages/ui/src/data. Each component in every state from its README.

/* ------------------------------------------------------------------
   StatCard, SegmentBar and Gauge
   ------------------------------------------------------------------ */

function StatsSpecimens() {
  const [loading, setLoading] = useState(false);
  return (
    <>
      <Specimen name="StatCard" note="design/components/standard/StatCard">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            href="#statcard"
            icon={BookOpen}
            tone="success"
            label="Logs this week"
            value="12"
            of="/ 15"
            trend={{ direction: "up", value: "2", sentiment: "good" }}
            comparison="more than last week"
            loading={loading}
          />
          <StatCard
            href="#statcard"
            icon={Wallet}
            tone="attention"
            label="Spent in November"
            value={formatTaka(29_000_000, { decimals: false })}
            tabular
            trend={{ direction: "up", value: "12%", sentiment: "attention" }}
            comparison="vs October"
            loading={loading}
          />
          <StatCard
            href="#statcard"
            icon={FolderKanban}
            label="Cards due this week"
            value="8"
            footer={<StatusTag status="missing">2 overdue</StatusTag>}
            loading={loading}
          />
          <StatCard
            icon={Users}
            tone="danger"
            label="Open requests"
            value="3"
            trend={{ direction: "down", value: "4", sentiment: "good" }}
            comparison="fewer than last week"
            loading={loading}
          />
          <StatCard
            icon={ReceiptText}
            tone="muted"
            label="Budget used"
            value="64%"
            progress={64}
            trend={{ direction: "flat", value: "0%" }}
            comparison="vs October"
            loading={loading}
          />
          <StatCard label="Logs this week" value="12" icon={BookOpen} loading />
        </div>
        <States label="Loading">
          <Button variant="secondary" size="sm" onClick={() => setLoading((v) => !v)}>
            {loading ? "Show figures" : "Show loading"}
          </Button>
        </States>
      </Specimen>

      <Specimen name="SegmentBar" note="design/components/standard/SegmentBar">
        <div className="flex max-w-[440px] flex-col gap-5">
          <SegmentBar label="Equipment" icon={ReceiptText} used={32_000_000} total={50_000_000} money />
          <SegmentBar label="Salary" icon={Users} used={29_100_000} total={32_000_000} money />
          <SegmentBar label="Travel" icon={MapPin} used={5_200_000} total={5_000_000} money />
          <SegmentBar label="Logs submitted" used={0} total={15} formatValue={(n) => `${n} logs`} />
        </div>
      </Specimen>

      <Specimen name="Gauge" note="design/components/standard/Gauge">
        <div className="bb-row gap-8">
          <Gauge value={26} label="Budget used" unit="budget" />
          <Gauge value={82} label="Logs submitted" unit="logs" tone="success" />
          <Gauge value={104} label="Travel budget used" unit="travel" tone="danger" />
          <Gauge value={0} label="Cards done" />
        </div>
      </Specimen>
    </>
  );
}

/* ------------------------------------------------------------------ */

export default function DataSection() {
  return (
    <>
      <StatsSpecimens />
    </>
  );
}
