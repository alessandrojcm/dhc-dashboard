defmodule DhcWeb.OpenApiVerifier do
  @moduledoc """
  Auth verifier for controller contract tests.

  Tests call `install/1` instead of nesting a `Verifier` module. Tokens of
  the form `<role>-token` resolve through the installed spec; anything else
  is `{:error, :invalid_token}` unless listed under `:tokens`.

  The spec belongs to the test process (Tasks it starts see it too), so
  suites that install one may run `async: true`.
  """

  @type claims :: %{
          required(:sub) => String.t(),
          required(:email) => String.t(),
          required(:roles) => [String.t()],
          required(:raw) => map()
        }

  @spec install(keyword()) :: :ok
  def install(opts) when is_list(opts) do
    Process.put(__MODULE__, Map.new(opts))
    :ok
  end

  @spec principal_id(String.t()) :: String.t()
  def principal_id(role) when is_binary(role) do
    spec()
    |> Map.get(:role_subs, %{})
    |> Map.fetch!(role)
  end

  @spec verify(term()) :: {:ok, claims()} | {:error, :invalid_token}
  def verify(token) when is_binary(token) do
    spec = spec()
    tokens = Map.get(spec, :tokens, %{})

    cond do
      is_map_key(tokens, token) ->
        claims(tokens[token])

      String.ends_with?(token, "-token") ->
        verify_role(spec, String.replace_suffix(token, "-token", ""))

      true ->
        {:error, :invalid_token}
    end
  end

  def verify(_token), do: {:error, :invalid_token}

  defp verify_role(spec, role) do
    allowed = Map.get(spec, :roles)
    accept_any? = Map.get(spec, :accept_any_role, false)

    if accept_any? or (is_list(allowed) and role in allowed) do
      {:ok,
       %{
         sub: sub_for(spec, role),
         email: email_for(spec, role),
         roles: [role],
         raw: %{}
       }}
    else
      {:error, :invalid_token}
    end
  end

  defp sub_for(spec, role) do
    role_subs = Map.get(spec, :role_subs, %{})

    cond do
      is_map_key(role_subs, role) -> role_subs[role]
      spec[:generate_sub] -> Ecto.UUID.generate()
      spec[:actor_id] -> spec.actor_id
      true -> Ecto.UUID.generate()
    end
  end

  defp email_for(spec, role) do
    case spec do
      %{role_email: email} when is_binary(email) -> email
      _ -> "#{role}@example.com"
    end
  end

  defp claims(%{sub: sub, email: email, roles: roles} = token) do
    {:ok,
     %{
       sub: sub,
       email: email,
       roles: roles,
       raw: Map.get(token, :raw, %{})
     }}
  end

  defp claims(%{email: email, roles: roles}) do
    {:ok, %{sub: Ecto.UUID.generate(), email: email, roles: roles, raw: %{}}}
  end

  defp spec do
    Enum.find_value([self() | Process.get(:"$callers", [])], %{}, fn pid ->
      with {:dictionary, dictionary} <- Process.info(pid, :dictionary),
           {__MODULE__, spec} <- List.keyfind(dictionary, __MODULE__, 0) do
        spec
      else
        _ -> nil
      end
    end)
  end
end
