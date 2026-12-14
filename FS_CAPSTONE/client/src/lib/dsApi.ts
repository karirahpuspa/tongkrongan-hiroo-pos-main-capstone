
import { api } from './api';

export interface DsDashboard {
  data_source: string;
  is_synthetic: boolean;
  has_data: boolean;
  sales_scope: string;

  period: {
    start_date: string;
    end_date: string;
  };

  kpi: {
    total_revenue: number;
    total_transactions: number;
    average_order_value: number;
    units_sold: number;
    currency: string;
  };

  daily: {
    date: string;
    revenue: number;
    transactions: number;
    units_sold: number;
    data_source: string;
  }[];

  menus: {
    menu_id: number;
    name: string;
    category: string;
    units_sold: number;
    revenue: number;
    data_source: string;
  }[];

  payments: {
    method: string;
    revenue: number;
    transactions: number;
    data_source: string;
  }[];

  quality: {
    input_orders: number;
    accepted_paid_orders: number;
    excluded_orders: number;
    issues: number;
    scope: string;
  };

  reservations: {
    data_source: string;
    is_synthetic: boolean;
    has_data: boolean;
    scope: string;

    period: {
      start_date: string;
      end_date: string;
    };

    date_basis: {
      completed_sales: string;
      cash_flow: string;
    };

    kpi: {
      total_reservations: number;
      completed_reservations: number;
      completed_sales: number;
      payments_received: number;
      refunds: number;
      net_cash_flow: number;
      currency: string;
    };

    daily: {
      date: string;
      reservations: number;
      completed_reservations: number;
      completed_sales: number;
      payments_received: number;
      refunds: number;
      net_cash_flow: number;
      data_source: string;
    }[];

    payments: {
      method: string;
      payments_received: number;
      refunds: number;
      net_cash_flow: number;
    }[];

    status_counts: Record<string, number>;

    quality: {
      excluded_reservations: number;
      issues: number;
      scope: string;
    };
  };
}

export const dsApi = {
  dashboard: (startDate: string, endDate: string) => {
    const params = new URLSearchParams({
      start_date: startDate,
      end_date: endDate,
    });

    return api.get<DsDashboard>(
      `/analytics/dashboard?${params.toString()}`
    );
  },
};
