# RockAssistent online (D47): só o app já compilado (scripts/package-online.sh) sobre o ASP.NET Core da Microsoft.
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble
COPY app /app
RUN mkdir /data && chown $APP_UID /data
USER $APP_UID
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["dotnet", "/app/traderock.dll", "--online", "--bind", "0.0.0.0", "--port", "8080", "--data-dir", "/data"]
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --start-interval=2s CMD ["dotnet", "/app/traderock.dll", "--healthcheck", "8080"]
