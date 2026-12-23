import type { WorkshopAttendee, WorkshopRefund } from "@dhc/api-client";

/** How the attendance desk and the door word one attendee's payment. */
export function paymentStatusLabel(
	registrationStatus: WorkshopAttendee["status"],
	refund?: WorkshopRefund,
): string {
	if (refund?.status === "completed") {
		return `Refunded ${formatCurrency(refund.refundAmount, "EUR")}`;
	}
	if (refund?.status === "processing" || refund?.status === "pending") {
		return "Refund processing";
	}
	if (refund?.status === "failed") return "Refund failed";
	if (refund?.status === "cancelled") return "Refund cancelled";
	if (registrationStatus === "confirmed") return "Paid";
	return "Payment pending";
}

export function paymentBadgeVariant(
	registrationStatus: WorkshopAttendee["status"],
	refund?: WorkshopRefund,
) {
	if (refund?.status === "failed") return "destructive" as const;
	if (
		refund?.status === "completed" ||
		refund?.status === "processing" ||
		refund?.status === "pending"
	) {
		return "secondary" as const;
	}
	if (registrationStatus === "confirmed") return "outline" as const;
	return "secondary" as const;
}

export function attendanceStatusLabel(
	status: WorkshopAttendee["attendanceStatus"],
): string {
	if (status === "attended") return "Checked in";
	if (status === "noShow") return "No show";
	if (status === "excused") return "Excused";
	return "Awaiting check-in";
}

export function attendanceBadgeVariant(
	status: WorkshopAttendee["attendanceStatus"],
) {
	if (status === "attended") return "default" as const;
	if (status === "noShow") return "destructive" as const;
	if (status === "excused") return "secondary" as const;
	return "outline" as const;
}

export function refundOf(refunds: WorkshopRefund[], attendeeId: string) {
	return refunds.find((refund) => refund.registrationId === attendeeId);
}

export function formatCurrency(amountInCents: number, currency: string | null) {
	return new Intl.NumberFormat("en-IE", {
		style: "currency",
		currency: currency ?? "EUR",
	}).format(amountInCents / 100);
}
