use std::collections::BTreeMap;

use chrono::NaiveDate;
use rust_decimal::Decimal;
use serde::Serialize;
use sqlx::{ FromRow, MySqlPool };


/**
* One report date. Estimates come from security_estimated_earnings_and_revenue (third party); actuals come from SEC
* filings. Either side is null when the dataset does not have it.
*/
#[derive(Debug, Default, Serialize, PartialEq)]
pub struct Earnings
{
	pub report_date: NaiveDate,
	pub eps_estimated: Option<Decimal>,
	pub eps_actual: Option<Decimal>,
	pub revenue_estimated: Option<i64>,
	pub revenue_actual: Option<Decimal>,
	pub accession_number: Option<String>,
}

#[derive(Debug, FromRow)]
struct EstimateRow
{
	report_date: NaiveDate,
	eps_estimated: Option<Decimal>,
	revenue_estimated: Option<i64>,
}

#[derive(Debug, FromRow)]
struct ActualRow
{
	report_date: NaiveDate,
	accession_number: String,
	actual_eps: Option<Decimal>,
	actual_revenue: Option<Decimal>,
}


/**
* Merge estimates and actuals by report date, newest first. Neither side is dropped when the other is missing.
*/
fn merge(estimates: Vec<EstimateRow>, actuals: Vec<ActualRow>, limit: usize) -> Vec<Earnings>
{
	let mut by_date: BTreeMap<NaiveDate, Earnings> = BTreeMap::new();

	for row in estimates
	{
		let entry = by_date.entry(row.report_date).or_insert_with(
			|| Earnings { report_date: row.report_date, ..Default::default() }
		);

		entry.eps_estimated = row.eps_estimated;
		entry.revenue_estimated = row.revenue_estimated;
	}

	// Actuals arrive newest accession first; amended filings sharing a report date keep the first value
	for row in actuals
	{
		let entry = by_date.entry(row.report_date).or_insert_with(
			|| Earnings { report_date: row.report_date, ..Default::default() }
		);

		if entry.accession_number.is_none()
		{
			entry.accession_number = Some(row.accession_number);
		}

		entry.eps_actual = entry.eps_actual.or(row.actual_eps);
		entry.revenue_actual = entry.revenue_actual.or(row.actual_revenue);
	}

	by_date.into_values().rev().take(limit).collect()
}

pub async fn select_by_cik(db: &MySqlPool, cik: &str, limit: u32) -> Result<Vec<Earnings>, sqlx::Error>
{
	let estimates: Vec<EstimateRow> = sqlx::query_as::<_, EstimateRow>(
		r#"
			SELECT report_date, eps_estimated, revenue_estimated
			FROM security_estimated_earnings_and_revenue
			WHERE security_cik = ?
			ORDER BY report_date DESC
			LIMIT ?
		"#
	).bind(
		cik
	).bind(
		limit
	).fetch_all(
		db
	).await?;

	// Filings only, so this does not go through the view's LEFT JOIN to estimates
	let actuals: Vec<ActualRow> = sqlx::query_as::<_, ActualRow>(
		r#"
			SELECT
				f.report_date,
				f.accession_number,
				eps.earnings_per_share AS actual_eps,
				COALESCE(rev.excluding_assessed_tax, rev.including_assessed_tax) AS actual_revenue
			FROM filing f
			LEFT JOIN filing_earnings_per_share_basic eps ON eps.filing_accession_number = f.accession_number
			LEFT JOIN filing_revenue_from_contract_with_customer rev ON rev.filing_accession_number = f.accession_number
			WHERE f.security_cik = ?
			AND f.report_date IS NOT NULL
			AND (eps.earnings_per_share IS NOT NULL OR rev.filing_accession_number IS NOT NULL)
			ORDER BY f.report_date DESC, f.accession_number DESC
			LIMIT ?
		"#
	).bind(
		cik
	).bind(
		limit
	).fetch_all(
		db
	).await?;

	Ok(merge(estimates, actuals, limit as usize))
}


#[cfg(test)]
mod tests
{
	use super::*;


	fn date(s: &str) -> NaiveDate
	{
		NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
	}

	fn estimate(report_date: &str, eps: Option<Decimal>, revenue: Option<i64>) -> EstimateRow
	{
		EstimateRow { report_date: date(report_date), eps_estimated: eps, revenue_estimated: revenue }
	}

	fn actual(report_date: &str, accession: &str, eps: Option<Decimal>, revenue: Option<Decimal>) -> ActualRow
	{
		ActualRow
		{
			report_date: date(report_date),
			accession_number: accession.into(),
			actual_eps: eps,
			actual_revenue: revenue,
		}
	}

	#[test]
	fn merges_without_losing_either_side()
	{
		let estimates = vec![
			estimate("2025-10-30", Some(Decimal::new(177, 2)), None),
			estimate("2025-06-28", Some(Decimal::new(143, 2)), Some(1)),
		];
		let actuals = vec![
			actual("2025-06-28", "b", Some(Decimal::new(157, 2)), None),
			actual("2025-06-28", "a", Some(Decimal::new(1, 0)), Some(Decimal::new(9, 0))),
			actual("2025-03-29", "c", Some(Decimal::new(165, 2)), None),
		];

		let merged: Vec<Earnings> = merge(estimates, actuals, 10);

		assert_eq!(merged.len(), 3);
		assert_eq!(merged[0].report_date, date("2025-10-30"));
		assert_eq!(merged[0].eps_actual, None);
		assert_eq!(merged[1].eps_estimated, Some(Decimal::new(143, 2)));
		assert_eq!(merged[1].eps_actual, Some(Decimal::new(157, 2)));
		assert_eq!(merged[1].revenue_actual, Some(Decimal::new(9, 0)));
		assert_eq!(merged[1].accession_number.as_deref(), Some("b"));
		assert_eq!(merge(vec![], vec![], 4), vec![]);
	}
}
