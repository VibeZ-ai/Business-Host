% Offline Business Ledger — MATLAB / GNU Octave Analytics Script
% Computes linear profit trend regression, 7-day moving average, and 7-day forecast.
% Usage:
%   octave --quiet analytics.m path/to/daily_profits.csv
%   matlab -batch "analytics('path/to/daily_profits.csv')"

function result = analytics(csvPath)
  if nargin < 1 || isempty(csvPath)
    % Sample vector when run standalone
    profits = [420, 510, 480, 630, 710, 690, 820, 790, 910, 960];
  else
    data = csvread(csvPath, 1, 1);
    profits = data(:, end)';
  end

  n = length(profits);
  x = 1:n;

  % Linear regression via least squares (polyfit degree 1)
  coeffs = polyfit(x, profits, 1);
  slope = coeffs(1);
  intercept = coeffs(2);

  % 7-day moving average
  win = min(7, n);
  ma7 = mean(profits(end-win+1:end));

  % Forecast next 7 days
  fx = (n+1):(n+7);
  forecast_days = max(0, slope .* fx + intercept);
  forecast_7d_total = sum(forecast_days);

  % Suggested safety reorder buffer (+25% over mean daily demand)
  safety_factor = 1.25;

  result = struct('slope', slope, 'intercept', intercept, ...
                  'moving_avg_7d', ma7, ...
                  'forecast_7d_total', forecast_7d_total, ...
                  'safety_factor', safety_factor);

  fprintf('MATLAB_ANALYTICS slope=%.2f ma7=%.2f forecast_7d=%.2f\n', ...
          slope, ma7, forecast_7d_total);
end
